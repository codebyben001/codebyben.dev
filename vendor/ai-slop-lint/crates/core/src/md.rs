//! Single-pass Markdown and plain-text prose segmenter.
//!
//! Skips YAML/TOML frontmatter, fenced and indented code blocks, inline code spans,
//! URLs and link destinations, HTML tags/comments, blockquotes, and inline quoted strings.
//! Preserves exact UTF-8 byte spans into the original source, records `<!-- stet ... -->`
//! inline suppressions, detects consecutive bold-lead bullet walls, and computes line/col
//! (UTF-8 and UTF-16) offsets for CLI, JSON, SARIF, and future LSP surfaces.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Barrier {
    None,
    /// Paragraph, heading, or block boundary — resets sentence state.
    Block,
    /// Inline skipped span (code span, quoted string, URL) — keeps sentence intact
    /// and emits a neutral placeholder token so surrounding gap patterns still match.
    InlineSkip,
}

#[derive(Debug, Clone, Copy)]
pub struct ProseSegment {
    pub start: usize,
    pub end: usize,
    pub para_id: u32,
    pub barrier_before: Barrier,
    pub in_heading: bool,
}

#[derive(Debug, Clone)]
pub struct StetDirective {
    /// `"all"` or a rule ID / family name.
    pub target: String,
    /// `None` means file-wide (`stet-file`); `Some(line)` applies to that line and the next paragraph.
    pub line: Option<usize>,
    pub para_id: Option<u32>,
}

#[derive(Debug, Clone, Copy)]
pub struct BoldBulletRun {
    pub start: usize,
    pub end: usize,
    pub count: usize,
}

#[derive(Debug, Clone)]
pub struct SegmentedDoc {
    pub segments: Vec<ProseSegment>,
    pub stet: Vec<StetDirective>,
    pub bold_bullet_runs: Vec<BoldBulletRun>,
}

impl SegmentedDoc {
    /// Returns 1-based `(line, col_utf8, col_utf16)` for a UTF-8 byte offset.
    pub fn line_col(&self, src: &str, byte_offset: usize) -> (usize, usize, usize) {
        let clamped = byte_offset.min(src.len());
        let bytes = src.as_bytes();
        let mut line = 1usize;
        let mut line_start = 0usize;
        for (i, &b) in bytes[..clamped].iter().enumerate() {
            if b == b'\n' {
                line += 1;
                line_start = i + 1;
            }
        }
        let slice = &src[line_start..clamped];
        let col_utf8 = slice.chars().count() + 1;
        let col_utf16 = slice.encode_utf16().count() + 1;
        (line, col_utf8, col_utf16)
    }
}

pub fn segment(src: &str, markdown: bool) -> SegmentedDoc {
    let bytes = src.as_bytes();
    if !markdown {
        return segment_plain(src);
    }

    let mut segments = Vec::with_capacity(64);
    let mut stet = Vec::new();
    let mut bold_bullet_runs = Vec::new();

    let mut pos = 0usize;
    let mut line_num = 1usize;
    let mut para_id: u32 = 0;
    let mut in_para = false;
    let mut prev_blank = true;

    // Skip YAML (`---`) or TOML (`+++`) frontmatter at byte 0.
    if bytes.starts_with(b"---\n")
        || bytes.starts_with(b"---\r\n")
        || bytes.starts_with(b"+++\n")
        || bytes.starts_with(b"+++\r\n")
    {
        let delim = &bytes[..3];
        if let Some(nl) = memchr_nl(bytes, 3) {
            let mut cur = nl + 1;
            let mut fm_lines = 1usize;
            while cur < bytes.len() {
                let end = memchr_nl(bytes, cur).unwrap_or(bytes.len());
                let line = trim_cr(&bytes[cur..end]);
                fm_lines += 1;
                cur = (end + 1).min(bytes.len());
                if line == delim {
                    pos = cur;
                    line_num += fm_lines;
                    break;
                }
            }
        }
    }

    let mut in_fence: Option<(u8, usize)> = None;
    let mut cur_bold_run: Option<(usize, usize, usize)> = None; // (start, end, count)
    let mut pending_stet_idxs: Vec<usize> = Vec::new();

    while pos < bytes.len() {
        let line_end = memchr_nl(bytes, pos).unwrap_or(bytes.len());
        let raw_line = trim_cr(&bytes[pos..line_end]);
        let next_pos = (line_end + 1).min(bytes.len());
        let trimmed = trim_leading_ws(raw_line);
        let indent = raw_line.len() - trimmed.len();

        // 1. Inside fenced code block
        if let Some((fchar, flen)) = in_fence {
            if is_closing_fence(trimmed, fchar, flen) {
                in_fence = None;
            }
            pos = next_pos;
            line_num += 1;
            continue;
        }

        // 2. Check opening fenced code block (``` or ~~~)
        if let Some((fchar, flen)) = detect_opening_fence(trimmed) {
            flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);
            in_fence = Some((fchar, flen));
            in_para = false;
            prev_blank = false;
            pos = next_pos;
            line_num += 1;
            continue;
        }

        // 3. Blank line terminates paragraph and bold-bullet run
        if trimmed.is_empty() {
            flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);
            in_para = false;
            prev_blank = true;
            pos = next_pos;
            line_num += 1;
            continue;
        }

        // 4. Indented code block (4+ spaces or leading tab after blank line)
        if prev_blank && (indent >= 4 || raw_line.first() == Some(&b'\t')) {
            flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);
            in_para = false;
            pos = next_pos;
            line_num += 1;
            continue;
        }

        // 5. Blockquotes (`> ...`): skip quoted text so citations do not false-positive
        if trimmed.starts_with(b">") {
            flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);
            in_para = false;
            prev_blank = false;
            pos = next_pos;
            line_num += 1;
            continue;
        }

        // 6. Markdown table rows (`| ... |`) and thematic breaks (`---`, `***`, `___`)
        if trimmed.starts_with(b"|") || is_thematic_break(trimmed) {
            flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);
            in_para = false;
            prev_blank = false;
            pos = next_pos;
            line_num += 1;
            continue;
        }

        // 7. Standalone HTML comment (`<!-- ... -->`) — check for `stet` directive
        if trimmed.starts_with(b"<!--") {
            if let Ok(line_str) = std::str::from_utf8(trimmed) {
                parse_stet_comments(line_str, line_num, None, &mut stet, &mut pending_stet_idxs);
            }
            pos = next_pos;
            line_num += 1;
            continue;
        }

        // 8. Headings (`# ...`)
        let mut line_start_off = pos + indent;
        let mut in_heading = false;
        if let Some(after_hashes) = strip_atx_heading(trimmed) {
            flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);
            in_heading = true;
            in_para = false;
            para_id += 1;
            bind_pending_stet(&mut stet, &mut pending_stet_idxs, para_id);
            line_start_off = pos + indent + (trimmed.len() - after_hashes.len());
        } else if let Some(after_bullet) = strip_list_marker(trimmed) {
            in_para = true;
            para_id += 1;
            bind_pending_stet(&mut stet, &mut pending_stet_idxs, para_id);
            line_start_off = pos + indent + (trimmed.len() - after_bullet.len());

            if is_bold_lead_item(after_bullet) {
                match &mut cur_bold_run {
                    Some((_s, e, count)) => {
                        *e = line_end;
                        *count += 1;
                    }
                    None => {
                        cur_bold_run = Some((pos + indent, line_end, 1));
                    }
                }
            } else {
                flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);
            }
        } else {
            flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);
            if !in_para {
                para_id += 1;
                in_para = true;
                bind_pending_stet(&mut stet, &mut pending_stet_idxs, para_id);
            }
        }

        // Inline scan of the prose portion of this line
        extract_inline_prose(
            src,
            line_start_off,
            pos + raw_line.len(),
            line_num,
            para_id,
            in_heading,
            &mut segments,
            &mut stet,
            &mut pending_stet_idxs,
        );

        if in_heading {
            in_para = false;
        }
        prev_blank = false;
        pos = next_pos;
        line_num += 1;
    }

    flush_bold_run(&mut cur_bold_run, &mut bold_bullet_runs);

    SegmentedDoc {
        segments,
        stet,
        bold_bullet_runs,
    }
}

fn segment_plain(src: &str) -> SegmentedDoc {
    let bytes = src.as_bytes();
    let mut segments = Vec::with_capacity(32);
    let mut pos = 0usize;
    let mut para_id = 1u32;
    let mut seg_start: Option<usize> = None;

    while pos < bytes.len() {
        let line_end = memchr_nl(bytes, pos).unwrap_or(bytes.len());
        let raw_line = trim_cr(&bytes[pos..line_end]);
        let next_pos = (line_end + 1).min(bytes.len());
        if trim_leading_ws(raw_line).is_empty() {
            if let Some(s) = seg_start.take() {
                segments.push(ProseSegment {
                    start: s,
                    end: pos,
                    para_id,
                    barrier_before: Barrier::Block,
                    in_heading: false,
                });
                para_id += 1;
            }
        } else if seg_start.is_none() {
            seg_start = Some(pos);
        }
        pos = next_pos;
    }
    if let Some(s) = seg_start {
        segments.push(ProseSegment {
            start: s,
            end: bytes.len(),
            para_id,
            barrier_before: Barrier::Block,
            in_heading: false,
        });
    }

    SegmentedDoc {
        segments,
        stet: Vec::new(),
        bold_bullet_runs: Vec::new(),
    }
}

#[allow(clippy::too_many_arguments)]
fn extract_inline_prose(
    src: &str,
    start: usize,
    end: usize,
    line_num: usize,
    para_id: u32,
    in_heading: bool,
    segments: &mut Vec<ProseSegment>,
    stet: &mut Vec<StetDirective>,
    pending_stet: &mut Vec<usize>,
) {
    let bytes = src.as_bytes();
    let mut i = start;
    let mut seg_start = start;
    let mut barrier = if segments
        .last()
        .map(|s| s.para_id != para_id || s.in_heading != in_heading)
        .unwrap_or(true)
    {
        Barrier::Block
    } else {
        Barrier::None
    };

    let push_seg =
        |s: usize, e: usize, barrier_flag: &mut Barrier, segs: &mut Vec<ProseSegment>| {
            if s < e {
                segs.push(ProseSegment {
                    start: s,
                    end: e,
                    para_id,
                    barrier_before: *barrier_flag,
                    in_heading,
                });
                *barrier_flag = Barrier::None;
            }
        };

    while i < end {
        let b = bytes[i];
        // Inline code span: `...` or ``...``
        if b == b'`' {
            push_seg(seg_start, i, &mut barrier, segments);
            let mut ticks = 0usize;
            while i + ticks < end && bytes[i + ticks] == b'`' {
                ticks += 1;
            }
            let mut j = i + ticks;
            let mut closed = false;
            while j + ticks <= end {
                if bytes[j..j + ticks].iter().all(|&c| c == b'`')
                    && (j + ticks == end || bytes[j + ticks] != b'`')
                {
                    j += ticks;
                    closed = true;
                    break;
                }
                j += 1;
            }
            i = if closed { j } else { end };
            seg_start = i;
            barrier = Barrier::InlineSkip;
            continue;
        }

        // Inline HTML comments or tags
        if b == b'<' {
            if bytes[i..end].starts_with(b"<!--") {
                push_seg(seg_start, i, &mut barrier, segments);
                let close = find_subslice(&bytes[i + 4..end], b"-->")
                    .map(|off| i + 4 + off + 3)
                    .unwrap_or(end);
                if let Ok(comment_str) = std::str::from_utf8(&bytes[i..close]) {
                    parse_stet_comments(comment_str, line_num, Some(para_id), stet, pending_stet);
                }
                i = close;
                seg_start = i;
                barrier = Barrier::InlineSkip;
                continue;
            }
            // Autolink `<https://...>` or HTML tag `<tag ...>`
            if i + 1 < end && (bytes[i + 1].is_ascii_alphabetic() || bytes[i + 1] == b'/') {
                if let Some(gt) = bytes[i + 1..end].iter().position(|&c| c == b'>') {
                    push_seg(seg_start, i, &mut barrier, segments);
                    i = i + 1 + gt + 1;
                    seg_start = i;
                    barrier = Barrier::InlineSkip;
                    continue;
                }
            }
        }

        // Markdown image `![alt](url)` -> skip whole image syntax
        if b == b'!' && i + 1 < end && bytes[i + 1] == b'[' {
            if let Some(close_br) = bytes[i + 2..end].iter().position(|&c| c == b']') {
                let after_br = i + 2 + close_br + 1;
                if after_br < end && bytes[after_br] == b'(' {
                    if let Some(close_par) =
                        bytes[after_br + 1..end].iter().position(|&c| c == b')')
                    {
                        push_seg(seg_start, i, &mut barrier, segments);
                        i = after_br + 1 + close_par + 1;
                        seg_start = i;
                        barrier = Barrier::InlineSkip;
                        continue;
                    }
                }
            }
        }

        // Markdown link `[visible label](url)` -> keep visible label, skip `(url)`
        if b == b'[' {
            if let Some(close_br) = bytes[i + 1..end].iter().position(|&c| c == b']') {
                let label_start = i + 1;
                let label_end = i + 1 + close_br;
                let after_br = label_end + 1;
                if after_br < end && bytes[after_br] == b'(' {
                    if let Some(close_par) =
                        bytes[after_br + 1..end].iter().position(|&c| c == b')')
                    {
                        push_seg(seg_start, i, &mut barrier, segments);
                        push_seg(label_start, label_end, &mut barrier, segments);
                        i = after_br + 1 + close_par + 1;
                        seg_start = i;
                        continue;
                    }
                }
            }
        }

        // Bare URL (`http://` or `https://`)
        if b == b'h'
            && (bytes[i..end].starts_with(b"https://") || bytes[i..end].starts_with(b"http://"))
        {
            push_seg(seg_start, i, &mut barrier, segments);
            let mut j = i;
            while j < end && !bytes[j].is_ascii_whitespace() && bytes[j] != b')' {
                j += 1;
            }
            i = j;
            seg_start = i;
            barrier = Barrier::InlineSkip;
            continue;
        }

        // Double-quoted inline spans `"..."` -> skip quoted citations/examples
        if b == b'"' {
            if let Some(close) = bytes[i + 1..end].iter().position(|&c| c == b'"') {
                // Only treat as quoted citation if not a stray inch mark and inside one line
                if close >= 2 {
                    push_seg(seg_start, i, &mut barrier, segments);
                    i = i + 1 + close + 1;
                    seg_start = i;
                    barrier = Barrier::InlineSkip;
                    continue;
                }
            }
        }

        // UTF-8 curly double quotes `“...”` (E2 80 9C .. E2 80 9D)
        if b == 0xE2 && i + 2 < end && bytes[i + 1] == 0x80 && bytes[i + 2] == 0x9C {
            if let Some(off) = find_subslice(&bytes[i + 3..end], &[0xE2, 0x80, 0x9D]) {
                push_seg(seg_start, i, &mut barrier, segments);
                i = i + 3 + off + 3;
                seg_start = i;
                barrier = Barrier::InlineSkip;
                continue;
            }
        }

        i += 1;
    }

    push_seg(seg_start, end, &mut barrier, segments);
}

fn parse_stet_comments(
    comment: &str,
    line_num: usize,
    para_id: Option<u32>,
    stet: &mut Vec<StetDirective>,
    pending_stet: &mut Vec<usize>,
) {
    let inner = comment
        .trim()
        .strip_prefix("<!--")
        .and_then(|s| s.strip_suffix("-->"))
        .unwrap_or("")
        .trim();

    if let Some(rest) = inner.strip_prefix("stet-file") {
        let target_part = rest.split(':').next().unwrap_or("").trim();
        for tok in target_part.split(|c: char| c.is_whitespace() || c == ',') {
            if !tok.is_empty() {
                stet.push(StetDirective {
                    target: tok.to_owned(),
                    line: None,
                    para_id: None,
                });
            }
        }
        return;
    }

    if let Some(rest) = inner.strip_prefix("stet") {
        if rest.starts_with(char::is_whitespace) || rest.starts_with(':') {
            let target_part = rest
                .trim_start_matches(':')
                .split(':')
                .next()
                .unwrap_or("")
                .trim();
            if target_part.is_empty() {
                let idx = stet.len();
                stet.push(StetDirective {
                    target: "all".to_owned(),
                    line: Some(line_num),
                    para_id,
                });
                if para_id.is_none() {
                    pending_stet.push(idx);
                }
            } else {
                for tok in target_part.split(|c: char| c.is_whitespace() || c == ',') {
                    if !tok.is_empty() {
                        let idx = stet.len();
                        stet.push(StetDirective {
                            target: tok.to_owned(),
                            line: Some(line_num),
                            para_id,
                        });
                        if para_id.is_none() {
                            pending_stet.push(idx);
                        }
                    }
                }
            }
        }
    }
}

fn bind_pending_stet(stet: &mut [StetDirective], pending: &mut Vec<usize>, para_id: u32) {
    for idx in pending.drain(..) {
        if let Some(d) = stet.get_mut(idx) {
            d.para_id = Some(para_id);
        }
    }
}

fn flush_bold_run(run: &mut Option<(usize, usize, usize)>, out: &mut Vec<BoldBulletRun>) {
    if let Some((start, end, count)) = run.take() {
        if count >= 2 {
            out.push(BoldBulletRun { start, end, count });
        }
    }
}

#[inline]
fn memchr_nl(bytes: &[u8], start: usize) -> Option<usize> {
    bytes[start..]
        .iter()
        .position(|&b| b == b'\n')
        .map(|off| start + off)
}

#[inline]
fn trim_cr(line: &[u8]) -> &[u8] {
    if line.last() == Some(&b'\r') {
        &line[..line.len() - 1]
    } else {
        line
    }
}

#[inline]
fn trim_leading_ws(line: &[u8]) -> &[u8] {
    let mut i = 0;
    while i < line.len() && (line[i] == b' ' || line[i] == b'\t') {
        i += 1;
    }
    &line[i..]
}

fn detect_opening_fence(trimmed: &[u8]) -> Option<(u8, usize)> {
    let first = *trimmed.first()?;
    if first != b'`' && first != b'~' {
        return None;
    }
    let count = trimmed.iter().take_while(|&&b| b == first).count();
    if count >= 3 {
        Some((first, count))
    } else {
        None
    }
}

fn is_closing_fence(trimmed: &[u8], fchar: u8, min_len: usize) -> bool {
    let count = trimmed.iter().take_while(|&&b| b == fchar).count();
    count >= min_len && trimmed[count..].iter().all(|&b| b == b' ' || b == b'\t')
}

fn is_thematic_break(trimmed: &[u8]) -> bool {
    if trimmed.len() < 3 {
        return false;
    }
    let first = trimmed[0];
    if first != b'-' && first != b'*' && first != b'_' {
        return false;
    }
    let mut count = 0usize;
    for &b in trimmed {
        if b == first {
            count += 1;
        } else if b != b' ' && b != b'\t' {
            return false;
        }
    }
    count >= 3
}

fn strip_atx_heading(trimmed: &[u8]) -> Option<&[u8]> {
    let hashes = trimmed.iter().take_while(|&&b| b == b'#').count();
    if (1..=6).contains(&hashes) && trimmed.get(hashes) == Some(&b' ') {
        Some(trim_leading_ws(&trimmed[hashes + 1..]))
    } else {
        None
    }
}

fn strip_list_marker(trimmed: &[u8]) -> Option<&[u8]> {
    if trimmed.len() >= 2
        && (trimmed[0] == b'-' || trimmed[0] == b'*' || trimmed[0] == b'+')
        && (trimmed[1] == b' ' || trimmed[1] == b'\t')
    {
        return Some(trim_leading_ws(&trimmed[2..]));
    }
    // Numbered list: `1. ` or `12) `
    let digits = trimmed.iter().take_while(|b| b.is_ascii_digit()).count();
    if (1..=4).contains(&digits)
        && trimmed.len() > digits + 1
        && (trimmed[digits] == b'.' || trimmed[digits] == b')')
        && (trimmed[digits + 1] == b' ' || trimmed[digits + 1] == b'\t')
    {
        return Some(trim_leading_ws(&trimmed[digits + 2..]));
    }
    None
}

fn is_bold_lead_item(after_bullet: &[u8]) -> bool {
    let marker: &[u8] = if after_bullet.starts_with(b"**") {
        b"**"
    } else if after_bullet.starts_with(b"__") {
        b"__"
    } else {
        return false;
    };
    let rest = &after_bullet[2..];
    let Some(close) = find_subslice(rest, marker) else {
        return false;
    };
    if close == 0 || close > 64 {
        return false;
    }
    // Bold lead if colon/period is inside (`**Label:** text` / `**Claim.** text`)
    // or separator immediately follows (`**Label**: text` / `**Label** — text` / `**Label** - text`)
    let after = trim_leading_ws(&rest[close + 2..]);
    let inside_colon = rest[close - 1] == b':';
    let inside_period_with_tail = rest[close - 1] == b'.' && !after.is_empty();
    let after_sep = after.starts_with(b":")
        || after.starts_with(b"- ")
        || after.starts_with(b"--")
        || after.starts_with("—".as_bytes())
        || after.starts_with("–".as_bytes());
    inside_colon || inside_period_with_tail || after_sep
}

fn find_subslice(haystack: &[u8], needle: &[u8]) -> Option<usize> {
    if needle.is_empty() || needle.len() > haystack.len() {
        return None;
    }
    haystack.windows(needle.len()).position(|w| w == needle)
}
