//! Minimal, strict, zero-dependency TOML subset parser shared by `build.rs` and runtime packs.
//! Supports: comments, strings (with escapes), integers, booleans, arrays (multi-line),
//! inline tables (`{ k = v }`), `[table]` headers (including dotted keys), and `[[array_table]]`.

use std::collections::BTreeMap;
use std::fmt;

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Str(String),
    Int(i64),
    Bool(bool),
    Array(Vec<Value>),
    Table(BTreeMap<String, Value>),
}

impl Value {
    pub fn as_str(&self) -> Option<&str> {
        match self {
            Value::Str(s) => Some(s),
            _ => None,
        }
    }

    pub fn as_int(&self) -> Option<i64> {
        match self {
            Value::Int(n) => Some(*n),
            _ => None,
        }
    }

    pub fn as_array(&self) -> Option<&[Value]> {
        match self {
            Value::Array(a) => Some(a),
            _ => None,
        }
    }

    pub fn as_table(&self) -> Option<&BTreeMap<String, Value>> {
        match self {
            Value::Table(t) => Some(t),
            _ => None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct TomlError {
    pub line: usize,
    pub message: String,
}

impl fmt::Display for TomlError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(
            f,
            "TOML parse error on line {}: {}",
            self.line, self.message
        )
    }
}

impl std::error::Error for TomlError {}

pub fn parse(input: &str) -> Result<BTreeMap<String, Value>, TomlError> {
    let mut p = Parser::new(input);
    p.parse_document()
}

struct Parser<'a> {
    bytes: &'a [u8],
    pos: usize,
    line: usize,
}

impl<'a> Parser<'a> {
    fn new(input: &'a str) -> Self {
        Self {
            bytes: input.as_bytes(),
            pos: 0,
            line: 1,
        }
    }

    fn err(&self, msg: impl Into<String>) -> TomlError {
        TomlError {
            line: self.line,
            message: msg.into(),
        }
    }

    fn peek(&self) -> Option<u8> {
        self.bytes.get(self.pos).copied()
    }

    fn bump(&mut self) -> Option<u8> {
        let b = self.bytes.get(self.pos).copied()?;
        self.pos += 1;
        if b == b'\n' {
            self.line += 1;
        }
        Some(b)
    }

    fn skip_ws_inline(&mut self) {
        while let Some(b) = self.peek() {
            if b == b' ' || b == b'\t' || b == b'\r' {
                self.bump();
            } else {
                break;
            }
        }
    }

    fn skip_ws_and_comments(&mut self) {
        loop {
            match self.peek() {
                Some(b' ' | b'\t' | b'\r' | b'\n') => {
                    self.bump();
                }
                Some(b'#') => {
                    while let Some(b) = self.bump() {
                        if b == b'\n' {
                            break;
                        }
                    }
                }
                _ => break,
            }
        }
    }

    fn skip_line_rest(&mut self) -> Result<(), TomlError> {
        self.skip_ws_inline();
        match self.peek() {
            None => Ok(()),
            Some(b'\n') => {
                self.bump();
                Ok(())
            }
            Some(b'#') => {
                while let Some(b) = self.bump() {
                    if b == b'\n' {
                        break;
                    }
                }
                Ok(())
            }
            Some(c) => Err(self.err(format!("unexpected trailing character '{}'", c as char))),
        }
    }

    fn parse_document(&mut self) -> Result<BTreeMap<String, Value>, TomlError> {
        let mut root = BTreeMap::new();
        let mut current_path: Vec<(String, bool)> = Vec::new(); // (key, is_array_last)

        loop {
            self.skip_ws_and_comments();
            let Some(b) = self.peek() else { break };

            if b == b'[' {
                self.bump();
                let is_array = self.peek() == Some(b'[');
                if is_array {
                    self.bump();
                }
                let keys = self.parse_key_path()?;
                self.skip_ws_inline();
                if self.bump() != Some(b']') {
                    return Err(self.err("expected ']' closing table header"));
                }
                if is_array && self.bump() != Some(b']') {
                    return Err(self.err("expected ']]' closing array table header"));
                }
                self.skip_line_rest()?;

                ensure_section(&mut root, &keys, is_array).map_err(|m| self.err(m))?;
                let len = keys.len();
                current_path = keys
                    .into_iter()
                    .enumerate()
                    .map(|(i, k)| (k, is_array && i + 1 == len))
                    .collect();
            } else {
                let keys = self.parse_key_path()?;
                self.skip_ws_inline();
                if self.bump() != Some(b'=') {
                    return Err(self.err("expected '=' after key"));
                }
                self.skip_ws_inline();
                let val = self.parse_value()?;
                self.skip_line_rest()?;

                let target =
                    resolve_current_mut(&mut root, &current_path).map_err(|m| self.err(m))?;
                insert_key_path(target, &keys, val).map_err(|m| self.err(m))?;
            }
        }
        Ok(root)
    }

    fn parse_key_path(&mut self) -> Result<Vec<String>, TomlError> {
        let mut keys = Vec::new();
        loop {
            self.skip_ws_inline();
            let k = match self.peek() {
                Some(b'"') => self.parse_basic_string()?,
                Some(b'\'') => self.parse_literal_string()?,
                _ => self.parse_bare_key()?,
            };
            keys.push(k);
            self.skip_ws_inline();
            if self.peek() == Some(b'.') {
                self.bump();
            } else {
                break;
            }
        }
        Ok(keys)
    }

    fn parse_bare_key(&mut self) -> Result<String, TomlError> {
        let start = self.pos;
        while let Some(b) = self.peek() {
            if b.is_ascii_alphanumeric() || b == b'_' || b == b'-' {
                self.bump();
            } else {
                break;
            }
        }
        if self.pos == start {
            return Err(self.err("expected key"));
        }
        let s = std::str::from_utf8(&self.bytes[start..self.pos])
            .map_err(|_| self.err("invalid UTF-8 in key"))?;
        Ok(s.to_owned())
    }

    fn parse_value(&mut self) -> Result<Value, TomlError> {
        self.skip_ws_inline();
        match self.peek() {
            Some(b'"') => Ok(Value::Str(self.parse_basic_string()?)),
            Some(b'\'') => Ok(Value::Str(self.parse_literal_string()?)),
            Some(b'[') => self.parse_array(),
            Some(b'{') => self.parse_inline_table(),
            Some(b't') if self.bytes[self.pos..].starts_with(b"true") => {
                self.pos += 4;
                Ok(Value::Bool(true))
            }
            Some(b'f') if self.bytes[self.pos..].starts_with(b"false") => {
                self.pos += 5;
                Ok(Value::Bool(false))
            }
            Some(b'-' | b'+' | b'0'..=b'9') => self.parse_int(),
            Some(c) => Err(self.err(format!("unexpected value start '{}'", c as char))),
            None => Err(self.err("unexpected end of input while parsing value")),
        }
    }

    fn parse_basic_string(&mut self) -> Result<String, TomlError> {
        if self.bump() != Some(b'"') {
            return Err(self.err("expected '\"'"));
        }
        let mut out = String::new();
        while let Some(b) = self.bump() {
            match b {
                b'"' => return Ok(out),
                b'\\' => {
                    let esc = self.bump().ok_or_else(|| self.err("unterminated escape"))?;
                    match esc {
                        b'"' => out.push('"'),
                        b'\\' => out.push('\\'),
                        b'n' => out.push('\n'),
                        b'r' => out.push('\r'),
                        b't' => out.push('\t'),
                        other => {
                            return Err(self.err(format!("unsupported escape \\{}", other as char)));
                        }
                    }
                }
                b'\n' => return Err(self.err("unterminated string before newline")),
                _ => {
                    // Decode UTF-8 char starting at pos - 1
                    let start = self.pos - 1;
                    let s = std::str::from_utf8(&self.bytes[start..])
                        .or_else(|e| {
                            std::str::from_utf8(&self.bytes[start..start + e.valid_up_to()])
                        })
                        .map_err(|_| self.err("invalid UTF-8 in string"))?;
                    let ch = s
                        .chars()
                        .next()
                        .ok_or_else(|| self.err("invalid UTF-8 char"))?;
                    out.push(ch);
                    self.pos = start + ch.len_utf8();
                }
            }
        }
        Err(self.err("unterminated string"))
    }

    fn parse_literal_string(&mut self) -> Result<String, TomlError> {
        if self.bump() != Some(b'\'') {
            return Err(self.err("expected '\''"));
        }
        let start = self.pos;
        while let Some(b) = self.bump() {
            if b == b'\'' {
                let s = std::str::from_utf8(&self.bytes[start..self.pos - 1])
                    .map_err(|_| self.err("invalid UTF-8 in literal string"))?;
                return Ok(s.to_owned());
            }
            if b == b'\n' {
                return Err(self.err("unterminated literal string"));
            }
        }
        Err(self.err("unterminated literal string"))
    }

    fn parse_int(&mut self) -> Result<Value, TomlError> {
        let start = self.pos;
        if matches!(self.peek(), Some(b'-' | b'+')) {
            self.bump();
        }
        while let Some(b) = self.peek() {
            if b.is_ascii_digit() || b == b'_' {
                self.bump();
            } else {
                break;
            }
        }
        let raw = std::str::from_utf8(&self.bytes[start..self.pos])
            .map_err(|_| self.err("invalid integer"))?
            .replace('_', "");
        let n = raw
            .parse::<i64>()
            .map_err(|_| self.err(format!("invalid integer '{raw}'")))?;
        Ok(Value::Int(n))
    }

    fn parse_array(&mut self) -> Result<Value, TomlError> {
        if self.bump() != Some(b'[') {
            return Err(self.err("expected '['"));
        }
        let mut items = Vec::new();
        loop {
            self.skip_ws_and_comments();
            if self.peek() == Some(b']') {
                self.bump();
                break;
            }
            items.push(self.parse_value()?);
            self.skip_ws_and_comments();
            match self.peek() {
                Some(b',') => {
                    self.bump();
                }
                Some(b']') => {
                    self.bump();
                    break;
                }
                _ => return Err(self.err("expected ',' or ']' in array")),
            }
        }
        Ok(Value::Array(items))
    }

    fn parse_inline_table(&mut self) -> Result<Value, TomlError> {
        if self.bump() != Some(b'{') {
            return Err(self.err("expected '{'"));
        }
        let mut tbl = BTreeMap::new();
        loop {
            self.skip_ws_inline();
            if self.peek() == Some(b'}') {
                self.bump();
                break;
            }
            let keys = self.parse_key_path()?;
            self.skip_ws_inline();
            if self.bump() != Some(b'=') {
                return Err(self.err("expected '=' in inline table"));
            }
            let val = self.parse_value()?;
            insert_key_path(&mut tbl, &keys, val).map_err(|m| self.err(m))?;
            self.skip_ws_inline();
            match self.peek() {
                Some(b',') => {
                    self.bump();
                }
                Some(b'}') => {
                    self.bump();
                    break;
                }
                _ => return Err(self.err("expected ',' or '}' in inline table")),
            }
        }
        Ok(Value::Table(tbl))
    }
}

fn ensure_section(
    root: &mut BTreeMap<String, Value>,
    keys: &[String],
    is_array: bool,
) -> Result<(), String> {
    let mut cur = root;
    for (idx, key) in keys.iter().enumerate() {
        let last = idx + 1 == keys.len();
        if last && is_array {
            let entry = cur
                .entry(key.clone())
                .or_insert_with(|| Value::Array(Vec::new()));
            let Value::Array(arr) = entry else {
                return Err(format!("key '{key}' is not an array table"));
            };
            arr.push(Value::Table(BTreeMap::new()));
            return Ok(());
        } else {
            let entry = cur
                .entry(key.clone())
                .or_insert_with(|| Value::Table(BTreeMap::new()));
            match entry {
                Value::Table(t) => cur = t,
                Value::Array(arr) => {
                    let Some(Value::Table(t)) = arr.last_mut() else {
                        return Err(format!("array '{key}' does not contain tables"));
                    };
                    cur = t;
                }
                _ => return Err(format!("key '{key}' conflicts with non-table value")),
            }
        }
    }
    Ok(())
}

fn resolve_current_mut<'a>(
    root: &'a mut BTreeMap<String, Value>,
    path: &[(String, bool)],
) -> Result<&'a mut BTreeMap<String, Value>, String> {
    let mut cur = root;
    for (key, _is_array) in path {
        let val = cur
            .get_mut(key)
            .ok_or_else(|| format!("missing section '{key}'"))?;
        match val {
            Value::Table(t) => cur = t,
            Value::Array(arr) => {
                let Some(Value::Table(t)) = arr.last_mut() else {
                    return Err(format!("section '{key}' array is empty"));
                };
                cur = t;
            }
            _ => return Err(format!("section '{key}' is not a table")),
        }
    }
    Ok(cur)
}

fn insert_key_path(
    target: &mut BTreeMap<String, Value>,
    keys: &[String],
    val: Value,
) -> Result<(), String> {
    let mut cur = target;
    for (idx, key) in keys.iter().enumerate() {
        if idx + 1 == keys.len() {
            if cur.contains_key(key) {
                return Err(format!("duplicate key '{key}'"));
            }
            cur.insert(key.clone(), val);
            return Ok(());
        }
        let entry = cur
            .entry(key.clone())
            .or_insert_with(|| Value::Table(BTreeMap::new()));
        let Value::Table(t) = entry else {
            return Err(format!("dotted key '{key}' collides with non-table"));
        };
        cur = t;
    }
    Ok(())
}
