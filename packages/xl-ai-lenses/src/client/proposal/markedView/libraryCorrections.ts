import type { Mark, Node } from "prosemirror-model";
import { EditorState, type Transaction } from "prosemirror-state";
import { AddMarkStep, RemoveMarkStep, type Step } from "prosemirror-transform";

// Two corrections for the library prosemirror-suggest-changes. The marked
// view gives the library a step on a document that has suggestions already.
// The library has two faults there (in our patched release 0.1.8, and also
// on its main branch of August 2026). The net-difference display does not
// have them: it gives the library one change on a document with no
// suggestion.

/**
 * The steps of a change, with each change of a style as a replacement of
 * its text. The library transforms a style step with a function that takes
 * a space away next to a removed word: the proposal document of the view
 * would lose that space.
 *
 * @internal
 */
export function withoutStyleSteps(change: Transaction): Step[] {
  return change.steps.flatMap((step, index) => {
    if (!(step instanceof AddMarkStep || step instanceof RemoveMarkStep)) {
      return [step];
    }
    const before = change.docs[index];
    const after = change.docs[index + 1] ?? change.doc;
    return EditorState.create({ doc: before }).tr.replace(
      step.from,
      step.to,
      after.slice(step.from, step.to),
    ).steps;
  });
}

/**
 * The document after a step, with the first value of each type and each
 * attribute that the step changed again. The library gives the second
 * change the value before it as its previous value. The previous value must
 * stay the first one (the value in the document of the app): a revert gives
 * it back. A change back to that value is no change. `id`: the ID of the
 * suggestions of the step from `before` to `after`.
 *
 * @internal
 */
export function withFirstValues(before: Node, after: Node, id: number): Node {
  const result = EditorState.create({ doc: after }).tr;
  after.descendants((node, pos) => {
    const fresh = node.marks.filter(
      (mark) => isModification(mark) && mark.attrs.id === id,
    );
    let marks = node.marks;
    for (const mark of fresh) {
      // A change of a type or an attribute moves no position: the node is
      // at the same position in `before`.
      const first = before
        .nodeAt(pos)
        ?.marks.find(
          (each) => isModification(each) && isOfSameValue(each, mark),
        );
      if (first === undefined) {
        continue;
      }
      marks = mark.removeFromSet(marks);
      if (!sameValue(first.attrs.previousValue, mark.attrs.newValue)) {
        marks = mark.type
          .create({ ...mark.attrs, previousValue: first.attrs.previousValue })
          .addToSet(marks);
      }
    }
    if (marks !== node.marks) {
      result.setNodeMarkup(pos, null, node.attrs, marks);
    }
    return true;
  });
  return result.doc;
}

function isModification(mark: Mark): boolean {
  return mark.type.name === "modification";
}

/** True if the two marks are changes of the same value of a node: its type, or the same attribute. */
function isOfSameValue(one: Mark, two: Mark): boolean {
  return (
    one.attrs.type === two.attrs.type &&
    one.attrs.attrName === two.attrs.attrName
  );
}

function sameValue(one: unknown, two: unknown): boolean {
  return JSON.stringify(one ?? null) === JSON.stringify(two ?? null);
}
