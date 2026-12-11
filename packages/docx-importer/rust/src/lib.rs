use std::io::Cursor;

use docspec_blocknote_writer::BlockNoteWriter;
use docspec_core::{StackTrackingSink, pipe};
use docspec_docx_reader::DocxReader;
use wasm_bindgen::prelude::*;

/// Returns UTF-8 BlockNote JSON, or None if DocSpec cannot convert the document.
#[wasm_bindgen]
pub fn import_docx(bytes: Vec<u8>) -> Option<Vec<u8>> {
    let reader = DocxReader::from_reader(Cursor::new(bytes)).ok()?;
    let mut json = Vec::new();
    let sink = StackTrackingSink::new(BlockNoteWriter::new(&mut json));
    pipe(reader, sink).ok()?;
    Some(json)
}
