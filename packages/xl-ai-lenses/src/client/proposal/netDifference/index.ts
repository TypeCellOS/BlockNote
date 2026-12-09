/**
 * The net-difference display of a review: the editor shows the difference
 * between the document of the app and the proposal document, made again
 * from these two documents after each tool call and each decision (see
 * `README.md`).
 *
 * The API of this folder for the other folders: they import only this
 * file. The other files export more only for the files of this folder and
 * for their unit tests.
 */
export { netDifferenceDisplay } from "./netDifferenceDisplay.js";
