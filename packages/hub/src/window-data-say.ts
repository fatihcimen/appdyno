/** What the pane is told in a person's words, which the window has in its own language too. */
export const DATA_SAY = {
  none: 'Open an app of yours to see its data',
  reading: 'Reading the data of %@',
  copying: 'Copying %@',
  pulled: 'Copied to the Desktop',
  pushed: 'Put %@ in %@',
  replaced: 'Replaced %@ in %@',
  restored: 'Restored %@',
  binary: 'No text or picture to show: %@',
  big: '%@ is too big to show here: Save copies it to the Desktop',
  unsupported: "This device opens no app's data",
  moved: "Another app's data is shown now: read it again before a change",
  recording: 'A change stops the app: stop the recording first',
  measuring: 'Not changed while a measure runs',
};

/** Those words with their values in place. */
export const said = (words: string, ...values: string[]) =>
  values.reduce((s, v) => s.replace('%@', v), words);
