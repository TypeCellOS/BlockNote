/**
 * The marked-view display of a review (experimental): the editor shows a
 * document with each open change of the agent as a suggestion that stays
 * from the tool call that made it to a decision (see `README.md`).
 *
 * The API of this folder for the other folders: they import only this
 * file. The other files export more only for the files of this folder and
 * for their unit tests.
 */
export { markedViewDisplay } from "./markedViewDisplay.js";
