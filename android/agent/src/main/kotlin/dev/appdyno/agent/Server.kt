package dev.appdyno.agent

import android.net.LocalServerSocket
import android.net.LocalSocket
import android.os.SystemClock
import org.json.JSONObject
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.system.exitProcess

/** How long the agent keeps its UI automation after the last host left. */
const val RELEASE_GRACE_MS = 2_000L

/**
 * The agent's server on an abstract unix socket (reachable only through adb on this device). The first
 * request of a connection must be `hello` with the launch token. Device work runs on one thread in order
 * (WorkLane); every request has a deadline after which the host gets TIMEOUT and the work is told to stop,
 * and a job stuck past it does not hold the requests behind it.
 */
class Server(private val opts: Options, private val handlers: Handlers) {
    private val timers = Executors.newSingleThreadScheduledExecutor { r -> Thread(r, "appdyno-timers").apply { isDaemon = true } }
    private val actions = WorkLane(timers)
    private val streams = Streams()

    /** The connections that asked for the animations off. */
    private val animationsOff = HashSet<LocalSocket>()
    private val finger = LiveFinger()

    @Volatile
    private var lastActivity = SystemClock.uptimeMillis()

    @Volatile
    private var connections = 0

    /** Those that asked for device work: a connection with only a stream and touches needs no UI automation. */
    @Volatile
    private var drivers = 0

    fun run() {
        val server = LocalServerSocket(opts.socket)
        timers.scheduleWithFixedDelay({
            if (connections == 0 && SystemClock.uptimeMillis() - lastActivity > opts.idleExitMs) {
                System.err.println("idle for ${opts.idleExitMs} ms, exiting")
                exitProcess(0)
            }
        }, 10, 10, TimeUnit.SECONDS)
        while (true) {
            val socket = server.accept()
            Thread({ serve(socket) }, "appdyno-conn").apply { isDaemon = true }.start()
        }
    }

    private fun serve(socket: LocalSocket) {
        synchronized(this) { connections++ }
        var stream: Stream? = null
        var drives = false
        val jobs = JobTable()
        try {
            val reader = FrameReader(socket.inputStream)
            val writer = FrameWriter(socket.outputStream)
            var authed = false
            while (true) {
                val frame = reader.read() ?: break
                lastActivity = SystemClock.uptimeMillis()
                if (frame !is Frame.Json) throw FrameException("the host sends JSON frames only")
                val msg = JSONObject(frame.text)
                val id = msg.optInt("id", -1)
                val method = msg.optString("method")
                val params = msg.optJSONObject("params") ?: JSONObject()
                if (!authed) {
                    if (method != "hello" || !handlers.tokenMatches(params.optString("token"))) {
                        writer.json(errorJson(id, AgentFailure("POLICY_DENIED", "hello with the launch token first")))
                        break
                    }
                    authed = true
                }
                // a request that fails here is answered, as one on the work lane is: the connection and its jobs go on
                try {
                    when (method) {
                        "hello" -> writer.json(resultJson(id, handlers.hello()))

                        "ping" -> writer.json(resultJson(id, handlers.ping()))

                        "cancel" -> {
                            jobs.cancel(OneValue.id(params))
                            writer.json(resultJson(id, JSONObject()))
                        }

                        "animations.set" -> {
                            val off = OneValue.off(params)
                            synchronized(animationsOff) {
                                if (off) animationsOff += socket else animationsOff -= socket
                                params.put("off", animationsOff.isNotEmpty())
                            }
                            submit(id, method, params, writer, jobs)
                        }

                        // on this thread, not the work lane: a person's finger and a stream wait for nothing
                        "touch" -> {
                            val touch = TouchRequest.from(params)
                            finger.phase(touch.phase, socket)
                            handlers.touch(touch)
                            writer.json(resultJson(id, JSONObject()))
                        }

                        "stream.start" -> {
                            stream?.let { streams.end(it) }
                            stream = streams.start(StreamRequest.from(params), ConnectionOutput(writer))
                            writer.json(resultJson(id, JSONObject()))
                            releaseIfNoDrivers()
                        }

                        "stream.clock" -> writer.json(resultJson(id, Results.streamClock(System.nanoTime())))

                        "stream.sync" -> {
                            streams.requestKey()
                            writer.json(resultJson(id, JSONObject()))
                        }

                        "stream.status" -> writer.json(resultJson(id, streams.status()))

                        // on this thread too: a read of an app that does not answer keeps the work lane for seconds
                        "person.here" -> {
                            Platform.userActivity()
                            writer.json(resultJson(id, JSONObject()))
                        }

                        "keyboard.hide" -> writer.json(resultJson(id, JSONObject().put("asked", Platform.hideKeyboard())))

                        "shutdown" -> {
                            writer.json(resultJson(id, JSONObject()))
                            exitProcess(0)
                        }

                        else -> {
                            if (!drives) {
                                drives = true
                                synchronized(this) { drivers++ }
                            }
                            submit(id, method, params, writer, jobs)
                        }
                    }
                } catch (t: Throwable) {
                    writer.json(errorJson(id, failureOf(t)))
                }
            }
        } catch (e: Throwable) {
            System.err.println("connection closed: $e")
        } finally {
            // nobody waits for its jobs: a wait or the touches queued behind it would hold the lane for the next host
            jobs.cancelAll()
            // the display and the codec go with the host, however it went
            stream?.let { streams.end(it) }
            try {
                if (finger.leftBy(socket)) handlers.cancelTouch()
            } catch (t: Throwable) {
                System.err.println("a finger left down was not lifted: $t")
            }
            try {
                socket.close()
            } catch (_: Throwable) {
            }
            // the host that wanted them off is gone, however it went
            if (synchronized(animationsOff) { animationsOff.remove(socket) && animationsOff.isEmpty() }) {
                actions.submit(Job(-1), 60_000, {}) { handlers.restoreAnimations() }
            }
            synchronized(this) {
                connections--
                if (drives) drivers--
            }
            lastActivity = SystemClock.uptimeMillis()
            releaseIfNoDrivers()
        }
    }

    /**
     * No host driving: accessibility off in the apps until the next one (an app starting meanwhile starts without
     * its cost, and a mirrored app is not slowed by it); after a short grace, so a host that reconnects at once keeps it.
     */
    private fun releaseIfNoDrivers() {
        if (drivers > 0) return
        timers.schedule({
            if (drivers == 0) actions.submit(Job(-1), 60_000, {}) { if (drivers == 0) handlers.release() }
        }, RELEASE_GRACE_MS, TimeUnit.MILLISECONDS)
    }

    private fun submit(id: Int, method: String, params: JSONObject, writer: FrameWriter, jobs: JobTable) {
        val job = Job(id)
        jobs.add(job)
        val answer = OneAnswer(id, writer)
        val deadlineMs = params.getLong("_deadlineMs").coerceIn(100, 600_000)
        actions.submit(job, deadlineMs, { answer.timeout(AgentFailure("TIMEOUT", "$method took longer than $deadlineMs ms")) }) {
            try {
                if (job.cancelled) throw AgentFailure("CANCELLED", "$method was cancelled before it started")
                val reply = handlers.handle(method, params, job)
                val text = resultJson(id, reply.result)
                answer.give { if (reply.binary != null) binaryThenJson(id, reply.binary, text) else json(text) }
            } catch (t: Throwable) {
                val failure = failureOf(t)
                answer.give { json(errorJson(id, failure)) }
                // an agent that cannot serve again, as the system holds UI automation for its own connection (Unreleased),
                // ends once it has said so: the system lets go of what it holds with the process
                if (failure.code == "AGENT_UNAVAILABLE") exitProcess(3)
            } finally {
                jobs.remove(job)
            }
        }
    }
}

/**
 * A request's one answer, whichever comes first: the job's, or the TIMEOUT of its deadline. The deadline's is claimed
 * on the one timers thread and written on a thread of its own: a host that stops reading holds a write for good, and
 * with the timers thread every later timeout, lane given up and idle exit.
 */
class OneAnswer(private val id: Int, private val writer: FrameWriter) {
    private val given = AtomicBoolean(false)

    fun timeout(failure: AgentFailure) {
        if (given.compareAndSet(false, true)) {
            Thread({ write { json(errorJson(id, failure)) } }, "appdyno-timeout").apply { isDaemon = true }.start()
        }
    }

    fun give(block: FrameWriter.() -> Unit) {
        if (given.compareAndSet(false, true)) write(block)
    }

    private fun write(block: FrameWriter.() -> Unit) {
        try {
            writer.block()
        } catch (e: Throwable) {
            System.err.println("write failed: $e")
        }
    }
}
