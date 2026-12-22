import { Fragment, type Mark, type Node } from "prosemirror-model";

// The removal of pairs: a repair for the look of the marked view.
//
// The library keeps each edit. If a tool call takes back a change of an
// earlier tool call, the view has a removal and an insertion of the same
// content next to each other: a pair. A pair changes nothing in the two
// documents of the view, but the user would see a change, and a review
// would not end when the agent takes back each of its changes.

/**
 * The document without the pairs: the content of a pair is plain again.
 * The pairs: the same words at the start or at the end of the removed and
 * the inserted text of one run of suggestions, and two blocks that are the
 * same next to each other.
 *
 * @internal
 */
export function withoutPairs(node: Node): Node {
  if (node.isLeaf) {
    return node;
  }
  let children: Node[] = [];
  node.forEach((child) => children.push(withoutPairs(child)));
  if (node.isTextblock) {
    children = withoutTextPairs(children);
  } else {
    children = withoutBlockPairs(children);
  }
  return node.copy(Fragment.fromArray(children));
}

/** One character of a text, with its marks. */
type Character = {
  node: Node;
  /** The insertion or the removal of the character. */
  place: Mark;
  /** The other marks of the character. */
  other: readonly Mark[];
};

/** Two blocks next to each other, one removed and one inserted, that are the same: one plain block. */
function withoutBlockPairs(children: Node[]): Node[] {
  const result: Node[] = [];
  for (const child of children) {
    const last = result.at(-1);
    const one = last?.marks.find(isPlaceMark);
    const two = child.marks.find(isPlaceMark);
    if (
      last !== undefined &&
      one !== undefined &&
      two !== undefined &&
      one.type !== two.type &&
      last
        .mark(one.removeFromSet(last.marks))
        .eq(child.mark(two.removeFromSet(child.marks)))
    ) {
      result[result.length - 1] = last.mark(one.removeFromSet(last.marks));
    } else {
      result.push(child);
    }
  }
  return result;
}

/** In each run of suggestions of a text: the same characters at the start or at the end of the removed and the inserted text are plain. */
function withoutTextPairs(children: Node[]): Node[] {
  const result: Node[] = [];
  let run: Character[] = [];
  for (const child of children) {
    const place = child.marks.find(isPlaceMark);
    if (place === undefined) {
      result.push(...withoutPairsOfRun(run), child);
      run = [];
      continue;
    }
    const other = place.removeFromSet(child.marks);
    if (child.isText) {
      for (const character of child.text ?? "") {
        const node = child.type.schema.text(character, child.marks);
        run.push({ node, place, other });
      }
    } else {
      run.push({ node: child, place, other });
    }
  }
  result.push(...withoutPairsOfRun(run));
  return result;
}

/** The nodes of one run of removed and inserted characters, without its pairs. */
function withoutPairsOfRun(run: readonly Character[]): Node[] {
  const removed = run.filter(({ place }) => place.type.name === "deletion");
  const inserted = run.filter(({ place }) => place.type.name === "insertion");
  let start = 0;
  while (
    start < removed.length &&
    start < inserted.length &&
    same(removed[start], inserted[start])
  ) {
    start++;
  }
  // A changed word is one change, as in the steps of the lens: a part of a
  // word does not become plain.
  while (cutsWord(removed, start) || cutsWord(inserted, start)) {
    start--;
  }
  let end = 0;
  while (
    end < removed.length - start &&
    end < inserted.length - start &&
    same(removed[removed.length - 1 - end], inserted[inserted.length - 1 - end])
  ) {
    end++;
  }
  while (
    cutsWord(removed, removed.length - end) ||
    cutsWord(inserted, inserted.length - end)
  ) {
    end--;
  }
  const plain = ({ node, other }: Character) => node.mark(other);
  return [
    ...removed.slice(0, start).map(plain),
    ...removed.slice(start, removed.length - end).map(({ node }) => node),
    ...inserted.slice(start, inserted.length - end).map(({ node }) => node),
    ...removed.slice(removed.length - end).map(plain),
  ];
}

/** True if the position `index` is between two characters of one word. */
function cutsWord(characters: readonly Character[], index: number): boolean {
  return isWord(characters[index - 1]) && isWord(characters[index]);
}

/** True for a letter, a digit or an underscore. */
function isWord(character: Character | undefined): boolean {
  return /[\p{L}\p{N}_]/u.test(character?.node.text ?? "");
}

/** True if the two characters are the same without their suggestion. */
function same(one: Character, two: Character): boolean {
  return one.node.mark(one.other).eq(two.node.mark(two.other));
}

/** True for the mark of an insertion or of a removal. */
function isPlaceMark(mark: Mark): boolean {
  return mark.type.name === "insertion" || mark.type.name === "deletion";
}
