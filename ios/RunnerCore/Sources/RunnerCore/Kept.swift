/// Which nodes of a screen that has more than `limit` a read keeps, in their order (each after its parent): what shows,
/// with all it stands in, before the rest. A long web page's words stand deeper than its boxes, and level by level a
/// read of 5,000 kept boxes far past the screen and none of the words on it.
public func kept(parents: [Int], shown: [Bool], limit: Int) -> [Int] {
    var keep = [Bool](repeating: false, count: parents.count)
    var count = 0
    for index in parents.indices where shown[index] && !keep[index] {
        var missing: [Int] = [], each = index
        while each >= 0, !keep[each] { missing.append(each); each = parents[each] }
        if count + missing.count > limit { break }
        for held in missing { keep[held] = true }
        count += missing.count
    }
    for index in parents.indices where !keep[index] && count < limit {
        if parents[index] >= 0, !keep[parents[index]] { continue }
        keep[index] = true
        count += 1
    }
    return parents.indices.filter { keep[$0] }
}
