#!/usr/bin/env python3
"""Extract all 9 Anki .apkg decks and media files into raw_data/ and public/media/."""

import io
import json
import os
import re
import sqlite3
import tempfile
import zipfile
import zstandard

UPLOAD_DIR = "/Users/munjongmin/.gemini/antigravity/brain/bfd7b2db-5f6d-41d7-8d9b-6ba1d1bf82b8/.user_uploaded"
OUT_DIR = "/Users/munjongmin/.gemini/antigravity/scratch/pharma-unified"
RAW_DIR = os.path.join(OUT_DIR, "raw_data")
MEDIA_DIR = os.path.join(OUT_DIR, "public", "media")

os.makedirs(RAW_DIR, exist_ok=True)
os.makedirs(MEDIA_DIR, exist_ok=True)

DECKS = [
    ("origin_diff", "기원식물_생약명_다른것만_모음.apkg", "media_1797838287935_6e01056b.apkg"),
    ("spec_id_mnemonics", "생약규격_확인시험_암기법.apkg", "media_1797838287935_668fcfd8.apkg"),
    ("chem_components", "생약_화학성분_암기_anki.apkg", "media_1797838287937_da52adb4.apkg"),
    ("qbank_pharmacognosy", "생약_이재영_문제은행_anki.apkg", "media_1797838287948_72aa5d62.apkg"),
    ("family_only", "생약_과명'만'암기.apkg", "media_1797838287951_65f3a82b.apkg"),
    ("spec_assay_marker", "생규_개념_정량법_지표성분_성상.apkg", "media_1797838287955_590416e4.apkg"),
    ("spec_concept", "생규_개념.apkg", "media_1797838287959_a8253cfc.apkg"),
    ("qbank_botany", "약용식물학문제은행.apkg", "media_1797838288099_3d06f722.apkg"),
    ("qbank_natprod", "천연물화학_문제은행.apkg", "media_1797838288406_25db438b.apkg"),
]


def decompress_zstd(raw: bytes) -> bytes:
    dctx = zstandard.ZstdDecompressor()
    with dctx.stream_reader(io.BytesIO(raw)) as reader:
        return reader.read()


def parse_anki21b_media_map(raw: bytes) -> dict:
    """Parse Anki's media map (either JSON or zstd-compressed protobuf MediaEntries)."""
    # Try plain JSON first
    try:
        return json.loads(raw.decode("utf-8"))
    except Exception:
        pass

    # Try zstd decompression
    try:
        data = decompress_zstd(raw)
    except Exception:
        data = raw

    # Try JSON after decompression
    try:
        return json.loads(data.decode("utf-8"))
    except Exception:
        pass

    # Parse Anki protobuf MediaEntries: repeated MediaEntry entries = 1;
    # MediaEntry: string name = 1; uint32 size = 2; bytes sha1 = 3;
    def read_varint(buf, pos):
        val = 0
        shift = 0
        while pos < len(buf):
            b = buf[pos]
            pos += 1
            val |= (b & 0x7F) << shift
            if not (b & 0x80):
                break
            shift += 7
        return val, pos

    result = {}
    pos = 0
    idx = 0
    while pos < len(data):
        tag, pos = read_varint(data, pos)
        field_num = tag >> 3
        wire_type = tag & 7
        if wire_type == 2:  # length-delimited
            length, pos = read_varint(data, pos)
            chunk = data[pos : pos + length]
            pos += length
            if field_num == 1:
                # Parse MediaEntry
                epos = 0
                name = None
                while epos < len(chunk):
                    etag, epos = read_varint(chunk, epos)
                    efield = etag >> 3
                    ewire = etag & 7
                    if ewire == 2:
                        elen, epos = read_varint(chunk, epos)
                        echunk = chunk[epos : epos + elen]
                        epos += elen
                        if efield == 1:
                            name = echunk.decode("utf-8", errors="replace")
                    elif ewire == 0:
                        _, epos = read_varint(chunk, epos)
                    else:
                        break
                if name:
                    result[str(idx)] = name
                idx += 1
        elif wire_type == 0:
            _, pos = read_varint(data, pos)
        else:
            break
    return result


def clean_html_text(html: str) -> str:
    """Convert HTML to readable plain text while keeping line breaks."""
    s = html or ""
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.IGNORECASE)
    s = re.sub(r"</(div|p|li|tr)>", "\n", s, flags=re.IGNORECASE)
    s = re.sub(r"<[^>]+>", "", s)
    s = s.replace("&nbsp;", " ").replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", '"')
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in s.splitlines()]
    return "\n".join([ln for ln in lines if ln])


def extract_images_from_html(html: str) -> list:
    return re.findall(r'<img[^>]+src=["\']([^"\']+)["\']', html or "", flags=re.IGNORECASE)


def main():
    summary = {}
    total_media = 0

    for key, orig_name, filename in DECKS:
        path = os.path.join(UPLOAD_DIR, filename)
        with zipfile.ZipFile(path, "r") as z:
            names = z.namelist()
            # Extract media
            media_map = {}
            if "media" in names:
                media_map = parse_anki21b_media_map(z.read("media"))
            extracted_media = []
            for num_key, media_name in media_map.items():
                if num_key in names:
                    raw_media = z.read(num_key)
                    # Check if zstd compressed (magic bytes 28 b5 2f fd)
                    if raw_media[:4] == b"\x28\xb5\x2f\xfd":
                        raw_media = decompress_zstd(raw_media)
                    out_media_path = os.path.join(MEDIA_DIR, media_name)
                    with open(out_media_path, "wb") as mf:
                        mf.write(raw_media)
                    extracted_media.append(media_name)
                    total_media += 1

            # Extract SQLite DB
            db_bytes = decompress_zstd(z.read("collection.anki21b"))
            with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as tf:
                tf.write(db_bytes)
                db_path = tf.name

            notes_out = []
            try:
                conn = sqlite3.connect(db_path)
                cur = conn.cursor()
                cur.execute("SELECT id, flds, tags FROM notes ORDER BY id")
                for nid, flds, tags in cur.fetchall():
                    parts = flds.split("\x1f")
                    front_html = parts[0] if len(parts) > 0 else ""
                    back_html = parts[1] if len(parts) > 1 else ""
                    front_text = clean_html_text(front_html)
                    back_text = clean_html_text(back_html)
                    # Skip dummy header card like ["Front", "Back"]
                    if front_text.strip() == "Front" and back_text.strip() == "Back":
                        continue
                    imgs = extract_images_from_html(front_html) + extract_images_from_html(back_html)
                    notes_out.append({
                        "id": nid,
                        "front_html": front_html,
                        "back_html": back_html,
                        "front": front_text,
                        "back": back_text,
                        "tags": [t for t in tags.strip().split() if t],
                        "images": list(dict.fromkeys(imgs)),
                    })
                conn.close()
            finally:
                os.unlink(db_path)

            out_json = os.path.join(RAW_DIR, f"{key}.json")
            with open(out_json, "w", encoding="utf-8") as f:
                json.dump(notes_out, f, ensure_ascii=False, indent=2)

            summary[key] = {
                "orig_name": orig_name,
                "notes": len(notes_out),
                "media_extracted": len(extracted_media),
                "sample_media": extracted_media[:3],
            }
            print(f"[OK] {key}: {len(notes_out)} notes, {len(extracted_media)} media")

    print(f"\nTotal media extracted: {total_media}")
    with open(os.path.join(RAW_DIR, "_summary.json"), "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
