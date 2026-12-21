#!/usr/bin/env python3
"""Build the unified cross-linked pharmacy study dataset (public/data/unified.json)."""

import json
import os
import re
from collections import defaultdict

MAIN_MD = "/Users/munjongmin/.gemini/antigravity/brain/bfd7b2db-5f6d-41d7-8d9b-6ba1d1bf82b8/scratch/main_mnemonics.md"
ROOT = "/Users/munjongmin/.gemini/antigravity/scratch/pharma-unified"
RAW_DIR = os.path.join(ROOT, "raw_data")
OUT_JSON = os.path.join(ROOT, "public", "data", "unified.json")

os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)


def slugify(text: str) -> str:
    s = re.sub(r"[^0-9a-zA-Z가-힣]+", "_", text.strip()).strip("_").lower()
    return s or "item"


def parse_main_mnemonics(md_path: str):
    """Parse main_mnemonics.md into families and drugs."""
    with open(md_path, "r", encoding="utf-8") as f:
        lines = f.readlines()

    families = []
    drugs = []
    cur_family = None
    cur_subfamily = None  # for section 58 (기타 식물학 수록 과)
    cur_drug = None

    family_header_re = re.compile(r"^(\d+)\.\s+(.+)$")

    for raw_line in lines:
        line = raw_line.rstrip("\n")
        stripped = line.strip()
        if not stripped or stripped.startswith("#") or stripped.startswith(">"):
            continue

        # Top-level numbered family
        m_fam = family_header_re.match(stripped)
        if m_fam:
            order = int(m_fam.group(1))
            rest = m_fam.group(2).strip()
            # Extract Korean name, Latin name in parens, and optional trailing note after '-'
            note_after = ""
            m_paren = re.search(r"\(([^)]+)\)", rest)
            if m_paren:
                name_ko = rest[: m_paren.start()].strip()
                name_latin = m_paren.group(1).strip()
                after = rest[m_paren.end() :].strip()
                if after.startswith("-"):
                    note_after = after[1:].strip()
            else:
                name_ko = rest
                name_latin = ""

            cur_family = {
                "id": f"fam_{order}",
                "order": order,
                "name_ko": name_ko,
                "name_latin": name_latin,
                "family_mnemonic": note_after,
                "in_main": True,
                "drug_ids": [],
            }
            families.append(cur_family)
            cur_subfamily = None
            cur_drug = None
            continue

        if cur_family is None:
            continue

        # Family mnemonic line
        if stripped.startswith("과명 암기법:"):
            val = stripped[len("과명 암기법:") :].strip()
            if val:
                if cur_family["family_mnemonic"] and val not in cur_family["family_mnemonic"]:
                    cur_family["family_mnemonic"] = f"{val} | {cur_family['family_mnemonic']}"
                else:
                    cur_family["family_mnemonic"] = val
            continue

        # Indentation level
        indent = len(line) - len(line.lstrip(" "))

        if stripped.startswith("* "):
            item_text = stripped[2:].strip()

            # Sub-item: 식물학 / 생약학
            if item_text.startswith("식물학:"):
                if cur_drug is not None:
                    cur_drug["main_mnemonics"]["botany"] = item_text[len("식물학:") :].strip()
                continue
            if item_text.startswith("생약학:"):
                if cur_drug is not None:
                    cur_drug["main_mnemonics"]["pharmacognosy"] = item_text[len("생약학:") :].strip()
                continue

            # Section 58 sub-family headers (e.g. "* 측백나무과 (Cupressaceae)")
            if cur_family["order"] == 58 and indent == 0 and "과 (" in item_text:
                m_p = re.search(r"\(([^)]+)\)", item_text)
                sf_ko = item_text[: m_p.start()].strip() if m_p else item_text
                sf_lat = m_p.group(1).strip() if m_p else ""
                cur_subfamily = {
                    "id": f"fam_58_{len(families)+1}",
                    "order": 58 + (len(families) - 57) * 0.1,
                    "name_ko": sf_ko,
                    "name_latin": sf_lat,
                    "family_mnemonic": "",
                    "in_main": True,
                    "is_other_botany": True,
                    "drug_ids": [],
                }
                families.append(cur_subfamily)
                cur_drug = None
                continue

            # Drug entry
            target_fam = cur_subfamily if cur_subfamily is not None else cur_family
            # Parse drug name + latin name + optional trailing note
            # Examples:
            #   "갈근 (Puerariae Radix)"
            #   "귤피 / 진피 (Citri Unshius Pericarpium) (운향과)"
            #   "맥각 (Ergota) - 맥각균과"
            #   "대계"
            sub_note = ""
            raw_item = item_text
            if " - " in raw_item:
                parts_dash = raw_item.split(" - ", 1)
                raw_item = parts_dash[0].strip()
                sub_note = parts_dash[1].strip()

            parens = re.findall(r"\(([^)]+)\)", raw_item)
            base_name_part = re.sub(r"\([^)]*\)", "", raw_item).strip()
            latin_name = parens[0].strip() if parens else ""
            extra_tag = parens[1].strip() if len(parens) > 1 else ""

            # Split aliases by "/"
            raw_aliases = [a.strip() for a in base_name_part.split("/") if a.strip()]
            primary_name = raw_aliases[0] if raw_aliases else base_name_part
            # Disambiguate 진피 (운향과 vs 물푸레나무과)
            display_name = primary_name
            if extra_tag:
                display_name = f"{primary_name} ({extra_tag})"

            drug_id = f"drug_{len(drugs)+1}_{slugify(primary_name)}"
            cur_drug = {
                "id": drug_id,
                "name_ko": display_name,
                "canonical_name": primary_name,
                "aliases": raw_aliases,
                "latin_name": latin_name,
                "family_id": target_fam["id"],
                "family_name_ko": sub_note if sub_note else target_fam["name_ko"],
                "family_name_latin": target_fam["name_latin"],
                "in_main": True,
                "main_mnemonics": {
                    "botany": "",
                    "pharmacognosy": "",
                },
                "origin_plants": [],
                "chemical_ids": [],
                "spec_id_tests": [],
                "spec_details": [],
                "related_questions": {
                    "pharmacognosy": [],
                    "botany": [],
                    "natprod": [],
                },
            }
            drugs.append(cur_drug)
            target_fam["drug_ids"].append(drug_id)

    # Remove empty placeholder section 58 container if its subfamilies were split out
    families = [f for f in families if not (f["order"] == 58 and not f["drug_ids"])]
    return families, drugs


# Manual alias equivalence map for Korean crude drug variants across decks
MANUAL_ALIASES = {
    "섬수": ["섬소"],
    "디기탈리스": ["디기탈리스엽", "디기탈리스 엽"],
    "인삼": ["백삼", "홍삼", "인삼엽"],
    "괄루인": ["괄루근", "과루인", "과루근"],
    "부자": ["정제부자", "포부자", "가공부자"],
    "초오": ["천오", "오두", "제천오"],
    "지황": ["숙지황", "생지황", "건지황"],
    "곽향": ["광곽향"],
    "방기": ["한방기", "목방기"],
    "노회": ["알로에"],
    "산초": ["촉초", "천초", "화초"],
    "귤피": ["진피"],
    "진피": ["우박피"],
    "산사": ["산사자"],
    "용아초": ["선학초"],
    "견우자": ["흑축", "백축"],
    "계피": ["육계", "계수피"],
    "은행": ["백과", "은행엽"],
    "코카": ["코카엽"],
    "대마": ["대마초", "대마인", "마자인"],
    "빈카": ["일일초"],
    "주목": ["비자나무류", "주목엽", "비자"],
    "질려자": ["백질려"],
    "잔대": ["사삼"],
    "당삼": ["만삼"],
    "목향": ["광목향", "운목향"],
    "감국": ["국화"],
    "작약": ["백작약", "적작약"],
    "카스카라사가라다": ["카스카라사그라다", "카스카라"],
    "카라발두": ["칼라바르두", "칼라바두"],
    "참기름": ["호마유", "흑지마", "호마인"],
    "오미자": ["남오미자", "북오미자"],
    "패모": ["절패모", "천패모"],
    "아편": ["앵속각"],
    "황련": ["호황련"],
    "우황": ["인공우황"],
    "대황": ["장엽대황"],
}


def build_drug_lookup(drugs):
    """Map normalized Korean names and Latin tokens -> list of drug dicts."""
    by_ko = defaultdict(list)
    by_latin = defaultdict(list)

    for d in drugs:
        names = set(d["aliases"])
        names.add(d["canonical_name"])
        for a in list(names):
            for extra in MANUAL_ALIASES.get(a, []):
                names.add(extra)
        # Store expanded match_names on drug for later
        d["_match_ko"] = sorted(names, key=len, reverse=True)
        for n in names:
            by_ko[n].append(d)

        if d["latin_name"]:
            # Split by /
            for part in d["latin_name"].split("/"):
                p = part.strip().lower()
                if len(p) >= 4:
                    by_latin[p].append(d)
    return by_ko, by_latin


def find_or_create_drug(name_ko: str, latin_name: str, fam_ko: str, fam_lat: str, families, drugs, by_ko):
    """Find existing drug by Korean name or create a new extra drug entry."""
    clean_ko = re.sub(r"\([^)]*\)", "", name_ko).strip()
    clean_ko = clean_ko.split("/")[0].strip()
    if not clean_ko:
        return None

    # Special disambiguation for 진피
    if clean_ko == "진피":
        if "물푸레" in fam_ko or "fraxini" in latin_name.lower() or "oleaceae" in fam_lat.lower():
            for d in by_ko.get("진피", []):
                if "물푸레" in d["family_name_ko"]:
                    return d
        else:
            for d in by_ko.get("귤피", []):
                return d

    if clean_ko in by_ko:
        return by_ko[clean_ko][0]

    # Try stripping trailing 부위 suffix like 엽, 근, 피, 자 only if exact match exists
    for suf in ["엽", "근", "피"]:
        if clean_ko.endswith(suf) and len(clean_ko) >= 3 and clean_ko[:-1] in by_ko:
            return by_ko[clean_ko[:-1]][0]

    # Find or create family
    target_fam = None
    fam_ko_clean = fam_ko.strip()
    fam_lat_clean = fam_lat.strip()
    for f in families:
        if fam_ko_clean and fam_ko_clean in f["name_ko"]:
            target_fam = f
            break
        if fam_lat_clean and f["name_latin"] and fam_lat_clean.lower() in f["name_latin"].lower():
            target_fam = f
            break

    if target_fam is None:
        if fam_ko_clean:
            target_fam = {
                "id": f"fam_extra_{len(families)+1}",
                "order": 100 + len(families),
                "name_ko": fam_ko_clean,
                "name_latin": fam_lat_clean,
                "family_mnemonic": "",
                "in_main": False,
                "drug_ids": [],
            }
            families.append(target_fam)
        else:
            # Put under "기타 추가 생약" family
            for f in families:
                if f["id"] == "fam_extra_misc":
                    target_fam = f
                    break
            if target_fam is None:
                target_fam = {
                    "id": "fam_extra_misc",
                    "order": 999,
                    "name_ko": "기타 추가 생약 (생규·성분·기원)",
                    "name_latin": "Additional Crude Drugs",
                    "family_mnemonic": "",
                    "in_main": False,
                    "drug_ids": [],
                }
                families.append(target_fam)

    drug_id = f"drug_{len(drugs)+1}_{slugify(clean_ko)}"
    new_drug = {
        "id": drug_id,
        "name_ko": clean_ko,
        "canonical_name": clean_ko,
        "aliases": [clean_ko],
        "latin_name": latin_name.strip(),
        "family_id": target_fam["id"],
        "family_name_ko": target_fam["name_ko"],
        "family_name_latin": target_fam["name_latin"],
        "in_main": False,
        "main_mnemonics": {
            "botany": "",
            "pharmacognosy": "",
        },
        "origin_plants": [],
        "chemical_ids": [],
        "spec_id_tests": [],
        "spec_details": [],
        "related_questions": {
            "pharmacognosy": [],
            "botany": [],
            "natprod": [],
        },
        "_match_ko": [clean_ko],
    }
    drugs.append(new_drug)
    target_fam["drug_ids"].append(drug_id)
    by_ko[clean_ko].append(new_drug)
    return new_drug


def integrate_origin_diff(families, drugs, by_ko):
    data = json.load(open(os.path.join(RAW_DIR, "origin_diff.json"), encoding="utf-8"))
    linked = 0
    for item in data:
        plant_name = item["front"].strip()
        back = item["back"].strip()
        lines = [ln.strip() for ln in back.splitlines() if ln.strip()]
        # Typical format:
        #   Line 1: "백합과 Liliaceae" or "측백나무과\nCupressaceae"
        #   Rest: "토복령(근경) Smilacis Rhizoma"
        full_back = " ".join(lines)
        m_fam_ko = re.search(r"([가-힣]+과)", full_back)
        fam_ko = m_fam_ko.group(1) if m_fam_ko else ""
        m_fam_lat = re.search(r"([A-Z][a-z]+aceae|Gramineae|Compositae|Leguminosae|Umbelliferae|Labiatae|Cruciferae)", full_back)
        fam_lat = m_fam_lat.group(1) if m_fam_lat else ""

        # Extract Korean drug name (after family)
        rest = full_back
        if fam_lat:
            idx = rest.find(fam_lat)
            if idx != -1:
                rest = rest[idx + len(fam_lat) :].strip()
        elif fam_ko:
            idx = rest.find(fam_ko)
            if idx != -1:
                rest = rest[idx + len(fam_ko) :].strip()

        # Drug name is first Korean word(s) before Latin name
        m_drug = re.search(r"^([가-힣/·]+(?:\([^)]*\))?)", rest)
        drug_raw = m_drug.group(1) if m_drug else ""
        m_lat = re.search(r"([A-Z][a-z]+(?:\s+[A-Z][a-z]+){0,3})", rest)
        drug_lat = m_lat.group(1) if m_lat else ""

        # Sometimes multiple drugs are listed, try matching existing drugs first
        matched_drugs = []
        for ko_name, dlist in by_ko.items():
            if len(ko_name) >= 2 and re.search(rf"(?<![가-힣]){re.escape(ko_name)}(?![가-힣])", rest):
                for d in dlist:
                    if d not in matched_drugs:
                        matched_drugs.append(d)

        if not matched_drugs and drug_raw:
            d = find_or_create_drug(drug_raw, drug_lat, fam_ko, fam_lat, families, drugs, by_ko)
            if d:
                matched_drugs.append(d)

        for d in matched_drugs:
            entry = {"plant_name": plant_name, "detail": full_back}
            if entry not in d["origin_plants"]:
                d["origin_plants"].append(entry)
            linked += 1
    return linked


def integrate_spec_id_mnemonics(families, drugs, by_ko):
    data = json.load(open(os.path.join(RAW_DIR, "spec_id_mnemonics.json"), encoding="utf-8"))
    linked = 0
    for item in data:
        drug_name = item["front"].strip()
        back = item["back"].strip()
        # Parse pairs of "분석법/법칙: ... \n 암기법: ..."
        tests = []
        cur_method = None
        for ln in back.splitlines():
            ln = ln.strip()
            if ln.startswith("분석법/법칙:"):
                cur_method = ln[len("분석법/법칙:") :].strip()
            elif ln.startswith("암기법:"):
                mn = ln[len("암기법:") :].strip()
                tests.append({"method": cur_method or "", "mnemonic": mn})
                cur_method = None
        if cur_method:
            tests.append({"method": cur_method, "mnemonic": ""})

        d = find_or_create_drug(drug_name, "", "", "", families, drugs, by_ko)
        if d:
            for t in tests:
                if t not in d["spec_id_tests"]:
                    d["spec_id_tests"].append(t)
            linked += 1
    return linked


def normalize_chem_class_group(class_raw: str) -> str:
    c = class_raw
    if "안트라퀴논" in c:
        return "안트라퀴논 배당체"
    if "강심배당체" in c:
        return "강심배당체"
    if "사포닌" in c:
        return "사포닌 배당체"
    if "플라보노이드" in c or "플라본" in c or "이소플라본" in c:
        return "플라보노이드 / 페놀"
    if "쿠마린" in c or "리그난" in c or "페닐프로파노이드" in c or "페놀" in c or "탄닌" in c or "스틸벤" in c or "퀴논" in c:
        return "페놀 / 쿠마린 / 리그난 / 탄닌"
    if "알칼로이드" in c:
        return "알칼로이드"
    if "테르펜" in c or "정유" in c or "이리도이드" in c or "세스퀴" in c or "디테르펜" in c or "모노테르펜" in c:
        return "테르펜 / 정유 / 이리도이드"
    if "배당체" in c or "청산" in c or "황배당체" in c:
        return "기타 배당체"
    return "기타 천연물 성분"


def integrate_chemicals(families, drugs, by_ko):
    data = json.load(open(os.path.join(RAW_DIR, "chem_components.json"), encoding="utf-8"))
    chemicals = []

    for idx, item in enumerate(data):
        name = item["front"].strip()
        back = item["back"].strip()

        def extract_field(label):
            m = re.search(rf"•\s*{label}:\s*(.+)", back)
            return m.group(1).strip() if m else ""

        class_raw = extract_field("계열")
        drugs_raw = extract_field("생약")
        test_method = extract_field("시험")
        action = extract_field("작용")

        chem_id = f"chem_{idx+1}_{slugify(name)[:28]}"
        linked_drug_ids = []

        # Parse drug names from drugs_raw: e.g. "대황(Rhei Rhizoma)·센나엽(Sennae Folium)·결명자(Cassiae Semen)"
        if drugs_raw:
            tokens = re.split(r"[·,/]", drugs_raw)
            for tok in tokens:
                tok = tok.strip()
                if not tok:
                    continue
                m_p = re.search(r"\(([^)]+)\)", tok)
                ko_part = re.sub(r"\([^)]*\)", "", tok).strip()
                lat_part = m_p.group(1).strip() if m_p else ""
                if not ko_part:
                    continue
                d = find_or_create_drug(ko_part, lat_part, "", "", families, drugs, by_ko)
                if d:
                    if d["id"] not in linked_drug_ids:
                        linked_drug_ids.append(d["id"])
                    if chem_id not in d["chemical_ids"]:
                        d["chemical_ids"].append(chem_id)

        chemicals.append({
            "id": chem_id,
            "name": name,
            "class_raw": class_raw,
            "class_group": normalize_chem_class_group(class_raw),
            "drugs_raw": drugs_raw,
            "drug_ids": linked_drug_ids,
            "test_method": test_method,
            "action": action,
            "related_questions": {
                "pharmacognosy": [],
                "botany": [],
                "natprod": [],
            },
        })
    return chemicals


def integrate_spec_decks(families, drugs, by_ko):
    """Merge & deduplicate spec_assay_marker and spec_concept into drug.spec_details + standalone.spec_general."""
    spec_general = []
    # Deduplication tracker per drug: (drug_id, category, normalized_content) -> dict
    drug_spec_map = {}

    for deck_name in ["spec_assay_marker", "spec_concept"]:
        data = json.load(open(os.path.join(RAW_DIR, f"{deck_name}.json"), encoding="utf-8"))
        # First pass: cards with Front = "생약명(카테고리)"
        known_cats = {"정량법", "지표성분", "성상", "확인시험", "순도시험", "HPLC/GC"}

        # Store reverse cards (Front = content, Back = drug_name [+ mnemonic]) so we can merge mnemonics
        reverse_mnemonics = {}  # (drug_ko, norm_content) -> mnemonic
        forward_seen = set()

        # Pass A: Identify forward cards "생약(카테고리)"
        parsed_items = []
        for item in data:
            f = item["front"].strip()
            b = item["back"].strip()
            m_fwd = re.match(r"^([가-힣a-zA-Z0-9\s/·]+?)\(([^)]+)\)\s*$", f)
            if m_fwd and m_fwd.group(2).strip() in known_cats:
                parsed_items.append(("fwd", m_fwd.group(1).strip(), m_fwd.group(2).strip(), b, deck_name))
                forward_seen.add((m_fwd.group(1).strip(), re.sub(r"\s+", "", b.splitlines()[0])))
            else:
                parsed_items.append(("other", f, "", b, deck_name))

        # Pass B: Process all items
        for kind, col1, cat, col2, src in parsed_items:
            if kind == "fwd":
                drug_ko = col1
                lines = [ln.strip() for ln in col2.splitlines() if ln.strip()]
                content = lines[0] if lines else col2
                extra_mn = " / ".join(lines[1:]) if len(lines) > 1 else ""
                d = find_or_create_drug(drug_ko, "", "", "", families, drugs, by_ko)
                if d:
                    key = (d["id"], cat, re.sub(r"\s+", "", content)[:60])
                    if key not in drug_spec_map:
                        entry = {"category": cat, "content": content, "extra_mnemonic": extra_mn, "source": src}
                        drug_spec_map[key] = entry
                        d["spec_details"].append(entry)
                    elif extra_mn and not drug_spec_map[key]["extra_mnemonic"]:
                        drug_spec_map[key]["extra_mnemonic"] = extra_mn
            else:
                # Check if this is the reverse side of a drug card:
                # col1 = content, col2 = "생약명\n암기법(optional)"
                b_lines = [ln.strip() for ln in col2.splitlines() if ln.strip()]
                first_b = b_lines[0] if b_lines else ""
                extra_mn = " / ".join(b_lines[1:]) if len(b_lines) > 1 else ""
                norm_c1 = re.sub(r"\s+", "", col1.splitlines()[0]) if col1 else ""

                # If first_b is a known drug name (or matches a forward_seen drug)
                if first_b in by_ko or any(first_b == dk for dk, _ in forward_seen):
                    d = find_or_create_drug(first_b, "", "", "", families, drugs, by_ko)
                    if d:
                        # Check if already present under any category
                        matched_existing = False
                        for (did, ecat, econt), entry in drug_spec_map.items():
                            if did == d["id"] and (norm_c1[:40] in econt or econt[:40] in norm_c1):
                                if extra_mn and not entry["extra_mnemonic"]:
                                    entry["extra_mnemonic"] = extra_mn
                                matched_existing = True
                                break
                        if not matched_existing:
                            inferred_cat = "확인시험" if src == "spec_concept" else "정량법/규격"
                            key = (d["id"], inferred_cat, norm_c1[:60])
                            entry = {"category": inferred_cat, "content": col1, "extra_mnemonic": extra_mn, "source": src}
                            drug_spec_map[key] = entry
                            d["spec_details"].append(entry)
                else:
                    # Standalone general spec concept!
                    spec_general.append({
                        "front": col1,
                        "back": col2,
                        "source": "생규 정량·지표·성상" if src == "spec_assay_marker" else "생규 일반개념",
                    })

    # Deduplicate spec_general bidirectional duplicates lightly
    seen_gen = set()
    dedup_gen = []
    for g in spec_general:
        sig = tuple(sorted([g["front"][:50], g["back"][:50]]))
        if sig not in seen_gen:
            seen_gen.add(sig)
            dedup_gen.append(g)

    return dedup_gen


# Ambiguous short Korean words that appear in general prose — require stricter context when matching questions
AMBIGUOUS_KO_TERMS = {
    "건강": ["건강(Zingiberis", "건강 ", "건강,", "건강·", "건강의", "건강은", "건강에", "생강", "건강"],
    "부자": ["부자(", "부자 ", "부자,", "부자·", "부자의", "부자는", "정제부자", "포부자", "가공부자", "aconit"],
    "은행": ["은행엽", "은행나무", "은행(", "백과", "ginkgo"],
    "승마": ["승마(", "승마 ", "승마,", "승마·", "승마의", "cimicifug"],
    "고목": ["고목(", "고목 ", "고목,", "고목·", "고목의", "picrasm"],
    "박하": ["박하", "mentha"],
    "마": [],  # never match single char
    "대계": ["대계", "cirsii"],
    "소계": ["소계(", "소계 ", "소계,", "소계·", "소계의"],
    "신의": ["신이(", "신이 ", "신이,", "신이·", "신이의", "magnolia"],
    "신이": ["신이(", "신이 ", "신이,", "신이·", "신이의", "magnolia"],
    "주사": ["주사(", "주사 ", "주사,", "주사·", "주사의", "황화수은", "hgs"],
    "개자": ["개자(", "개자 ", "개자,", "개자·", "개자의", "이소치오시안"],
    "석고": ["석고(", "석고 ", "석고,", "석고·", "석고의", "황산칼슘"],
    "교이": ["교이(", "교이 ", "교이,", "교이·", "교이의", "맥아당"],
    "오약": ["오약(", "오약 ", "오약,", "오약·", "오약의", "lindera"],
    "상지": ["상지(", "상지 ", "상지,", "상지·", "상지의", "mori ramulus"],
    "원지": ["원지(", "원지 ", "원지,", "원지·", "원지의", "polygala"],
    "백지": ["백지(", "백지 ", "백지,", "백지·", "백지의", "dahurica"],
    "고삼": ["고삼", "sophora"],
}

def compile_drug_matchers(drugs):
    """Precompile fast matchers for each drug."""
    matchers = {}
    generic_latin = {"oleum", "radix", "cortex", "folium", "fructus", "semen", "herba", "rhizoma"}
    for d in drugs:
        latin_subs = []
        latin_res = []
        if d["latin_name"]:
            for part in d["latin_name"].split("/"):
                p = part.strip().lower()
                if len(p) >= 5:
                    latin_subs.append(p)
                tokens = p.split()
                if tokens and len(tokens[0]) >= 6 and tokens[0] not in generic_latin:
                    latin_res.append(re.compile(rf"\b{re.escape(tokens[0])}"))

        ko_cues = []
        ko_res = []
        for name in d.get("_match_ko", []):
            if len(name) < 2:
                continue
            if name in AMBIGUOUS_KO_TERMS:
                ko_cues.extend(AMBIGUOUS_KO_TERMS[name])
            else:
                ko_res.append(re.compile(rf"(?<![가-힣]){re.escape(name)}(?=[은는이가의를에와과도만서로\s,\.\(\)\-·/①②③④⑤]|$)"))
        matchers[d["id"]] = (latin_subs, latin_res, ko_cues, ko_res)
    return matchers


def text_matches_drug_fast(text: str, text_lower: str, matcher) -> bool:
    latin_subs, latin_res, ko_cues, ko_res = matcher
    for s in latin_subs:
        if s in text_lower:
            return True
    for r in latin_res:
        if r.search(text_lower):
            return True
    for c in ko_cues:
        if c in text_lower:
            return True
    for r in ko_res:
        if r.search(text):
            return True
    return False


def build_chem_match_terms(chem: dict) -> list:
    """Extract clean searchable compiled matchers from chemical name."""
    raw = chem["name"]
    parts = re.split(r"[/()·,]", raw)
    terms = []
    seen = set()
    for p in parts:
        p = p.strip()
        p = re.sub(r"\s+[A-Z]~[A-Z]$", "", p).strip()
        p = re.sub(r"\s+등$", "", p).strip()
        pl = p.lower()
        if len(pl) >= 4 and pl not in seen:
            seen.add(pl)
            if pl.isascii():
                terms.append((True, re.compile(rf"\b{re.escape(pl)}")))
            else:
                terms.append((False, pl))
    return terms


def integrate_questions(families, drugs, chemicals):
    qbanks = [
        ("pharmacognosy", "생약학 (이재영)", "qbank_pharmacognosy.json"),
        ("botany", "약용식물학", "qbank_botany.json"),
        ("natprod", "천연물화학", "qbank_natprod.json"),
    ]

    drug_matchers = compile_drug_matchers(drugs)
    chem_terms = {c["id"]: build_chem_match_terms(c) for c in chemicals}
    fam_matchers = []
    for f in families:
        if f["in_main"]:
            f_ko_res = [
                re.compile(rf"(?<![가-힣]){re.escape(p.strip())}")
                for p in f["name_ko"].split("/")
                if len(p.strip()) >= 2 and p.strip().endswith("과")
            ]
            f_lat_subs = [p.strip().lower() for p in f["name_latin"].split("/") if len(p.strip()) >= 5]
            fam_matchers.append((f["id"], f_ko_res, f_lat_subs))

    questions = {}
    unlinked_questions = {"pharmacognosy": [], "botany": [], "natprod": []}

    for subj_key, subj_label, filename in qbanks:
        data = json.load(open(os.path.join(RAW_DIR, filename), encoding="utf-8"))
        for idx, item in enumerate(data):
            qid = f"q_{subj_key}_{idx+1}"
            full_text = f"{item['front']}\n{item['back']}"
            full_lower = full_text.lower()

            linked_drugs = []
            for d in drugs:
                if text_matches_drug_fast(full_text, full_lower, drug_matchers[d["id"]]):
                    linked_drugs.append(d["id"])
                    d["related_questions"][subj_key].append(qid)

            linked_chems = []
            for c in chemicals:
                terms = chem_terms[c["id"]]
                if any((pat.search(full_lower) if is_re else (pat in full_lower)) for is_re, pat in terms):
                    linked_chems.append(c["id"])
                    c["related_questions"][subj_key].append(qid)

            linked_fams = []
            for fid, f_ko_res, f_lat_subs in fam_matchers:
                if any(r.search(full_text) for r in f_ko_res) or any(fl in full_lower for fl in f_lat_subs):
                    linked_fams.append(fid)

            is_linked = bool(linked_drugs or linked_chems)
            questions[qid] = {
                "id": qid,
                "subject": subj_key,
                "subject_label": subj_label,
                "front": item["front"],
                "back": item["back"],
                "images": item.get("images", []),
                "linked_drug_ids": linked_drugs,
                "linked_chem_ids": linked_chems,
                "linked_family_ids": linked_fams,
                "is_linked": is_linked,
            }
            if not is_linked:
                unlinked_questions[subj_key].append(qid)

    return questions, unlinked_questions


def integrate_family_only(families):
    data = json.load(open(os.path.join(RAW_DIR, "family_only.json"), encoding="utf-8"))
    out = []
    for item in data:
        lat = item["front"].strip()
        ko = item["back"].strip()
        main_fam_id = None
        for f in families:
            if f["in_main"]:
                if lat.lower() in f["name_latin"].lower() or (ko and ko in f["name_ko"]):
                    main_fam_id = f["id"]
                    break
        out.append({
            "latin": lat,
            "ko": ko,
            "main_family_id": main_fam_id,
        })
    return out


def main():
    families, drugs = parse_main_mnemonics(MAIN_MD)
    by_ko, _ = build_drug_lookup(drugs)

    origin_links = integrate_origin_diff(families, drugs, by_ko)
    spec_id_links = integrate_spec_id_mnemonics(families, drugs, by_ko)
    chemicals = integrate_chemicals(families, drugs, by_ko)
    spec_general = integrate_spec_decks(families, drugs, by_ko)
    questions, unlinked_questions = integrate_questions(families, drugs, chemicals)
    family_only = integrate_family_only(families)

    # Clean internal helper keys
    for d in drugs:
        d.pop("_match_ko", None)

    # Compute stats
    total_q = len(questions)
    linked_q = sum(1 for q in questions.values() if q["is_linked"])
    main_drugs = sum(1 for d in drugs if d["in_main"])
    extra_drugs = sum(1 for d in drugs if not d["in_main"])

    stats = {
        "total_families": len(families),
        "main_families": sum(1 for f in families if f["in_main"]),
        "total_drugs": len(drugs),
        "main_drugs": main_drugs,
        "extra_drugs": extra_drugs,
        "total_chemicals": len(chemicals),
        "total_questions": total_q,
        "linked_questions": linked_q,
        "unlinked_questions": {k: len(v) for k, v in unlinked_questions.items()},
        "origin_links": origin_links,
        "spec_id_links": spec_id_links,
        "spec_general_count": len(spec_general),
        "family_only_count": len(family_only),
    }

    payload = {
        "stats": stats,
        "families": families,
        "drugs": drugs,
        "chemicals": chemicals,
        "questions": questions,
        "standalone": {
            "family_only": family_only,
            "spec_general": spec_general,
            "unlinked_questions": unlinked_questions,
        },
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print("=== UNIFIED DATASET BUILT ===")
    print(json.dumps(stats, ensure_ascii=False, indent=2))
    print(f"Output size: {os.path.getsize(OUT_JSON) / 1024:.1f} KB")


if __name__ == "__main__":
    main()
