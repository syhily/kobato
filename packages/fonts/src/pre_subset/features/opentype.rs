use opentype::Font;
use opentype::layout::{Class, Coverage, Lookups};
use std::fmt;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct TableError {
    table: &'static str,
    offset: Option<u32>,
    size: Option<u32>,
    message: String,
}

impl TableError {
    pub fn read(font: &Font, tag: &[u8; 4], table: &'static str, message: impl Into<String>) -> Self {
        let record = font.offsets.records.iter().find(|record| record.tag.0 == *tag);
        Self {
            table,
            offset: record.map(|record| record.offset),
            size: record.map(|record| record.size),
            message: message.into(),
        }
    }
}

impl fmt::Display for TableError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "failed to read the {} table", self.table)?;
        if let (Some(offset), Some(size)) = (self.offset, self.size) {
            write!(f, " (offset={offset}, size={size})")?;
        }
        write!(f, ": {}", self.message)
    }
}

impl std::error::Error for TableError {}

pub fn subtables<'a, T>(lookups: &'a Lookups<T>) -> impl Iterator<Item = &'a T> + 'a {
    lookups.records.iter().flat_map(|record| record.tables.iter())
}

pub fn collect_glyph_id_from_format_1_and_2(coverages: &[Coverage], result: &mut Vec<u16>) {
    coverages.iter().for_each(|c| match c {
        Coverage::Format1(cov) => cov.glyph_ids.iter().for_each(|center| {
            result.push(*center);
        }),
        Coverage::Format2(cov) => cov.records.iter().for_each(|r| {
            for x in r.start_glyph_id..=r.end_glyph_id {
                result.push(x);
            }
        }),
    })
}

pub fn collect_glyph_id_from_class(class: &Class, result: &mut Vec<u16>) {
    match class {
        Class::Format1(class1) => {
            let end = class1.start_glyph_id.saturating_add(class1.glyph_count);
            for glyph_id in class1.start_glyph_id..end {
                result.push(glyph_id);
            }
        }
        Class::Format2(class2) => {
            for record in class2.records.iter() {
                for glyph_id in record.start_glyph_id..=record.end_glyph_id {
                    result.push(glyph_id);
                }
            }
        }
    }
}
