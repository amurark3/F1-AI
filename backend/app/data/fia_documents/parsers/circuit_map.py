"""The circuit map competition note: sectors, straight-mode zones and overtake points.

The PDF text comes out in a jumbled but stable order::

    CIRCUIT DATA
    SECTOR 3 / 2 / 1          headings
    -  1.752km                lengths, in S3, S2, S1 order
    SPEED TRAP  [T] / INTERMEDIATE 2  [S2]
    -  210m before T1         speed trap, I2, I1 (I1 shares its line with
    -  80m before T12         its heading)
    -  80m before T6 INTERMEDIATE 1  [S1]
    CIRCUIT CENTRELINE LENGTH -  5.419km
    -   ZONE A1   -          zone names (or N/A when there are none)
    ACTIVATION
    DETECTION 40m after T16   N normal-grip openings, N low-grip openings,
    ...                       then the overtake activation and detection

A zone's two values can sit inline on its own "ZONE" line instead (Las Vegas
A3). Every point is printed as a distance from a corner; the text is kept as
printed and the corner and offset are read from the first "40m after T16",
"80m before T6", or a bare corner ("Exit T16", "Apex T18", "T3 exit") in it, which sits on the
corner (offset 0); "Pit Exit" alone names no corner.
"""

from __future__ import annotations

from dataclasses import dataclass
import re

from app.data.fia_documents.text import DocumentParseError, clean, squash

#: Sector lengths must add up to the lap within this many kilometres.
_LAP_TOLERANCE_KM = 0.01
_POINT = r"\d+m\s+(?:after|before)\s+T\d+"
_LAP = re.compile(r"CIRCUIT CENTRELINE LENGTH\s*-\s*(?P<km>\d+\.\d+)\s*km")
_SECTOR_LENGTH = re.compile(r"^-\s+(?P<km>\d+\.\d+)\s*km\s*$", re.MULTILINE)
_LINES = re.compile(
    r"SPEED TRAP\s+\[T\]\s+INTERMEDIATE 2\s+\[S2\]\s+-\s+(?P<trap>[^\n]+)\n-\s+(?P<i2>[^\n]+)\n"
    r"-\s+(?P<i1>[^\n]+?)\s+INTERMEDIATE 1\s+\[S1\]"
)
_ZONE = re.compile(r"^-\s+ZONE\s+(?P<name>A\d+)\s+-(?P<rest>.*)$", re.MULTILINE)
_INLINE_VALUE = re.compile(rf"{_POINT}|N/A", re.IGNORECASE)
_BLOCK = re.compile(r"ACTIVATION\s*\nDETECTION[ \t]*(?P<block>.*)", re.DOTALL)
_ENTRY = re.compile(r"^(?:.*\bT\d+\b.*|\d+m\s+(?:after|before)\s+.+|N/A)$", re.IGNORECASE)
_CORNER = re.compile(r"(?P<metres>\d+)m\s+(?P<way>after|before)\s+T(?P<corner>\d+)|\bT(?P<on>\d+)")


@dataclass(frozen=True)
class Anchor:
    #: The FIA's wording, whitespace normalised.
    text: str
    #: The corner the text measures from; ``None`` when the text names no distance from one.
    corner: int | None
    #: Metres from that corner along the lap; negative before it, 0 for "Exit T16".
    offset_m: int | None


@dataclass(frozen=True)
class StraightModeZone:
    zone: str
    normal_grip: Anchor
    #: ``None`` when the note prints N/A: the zone stays closed in low grip.
    low_grip: Anchor | None


@dataclass(frozen=True)
class OvertakePoints:
    detection: Anchor
    activation: Anchor


@dataclass(frozen=True)
class CircuitMapNotes:
    lap_km: float
    #: S1, S2, S3.
    sectors_km: tuple[float, float, float]
    #: The end of S1 and of S2.
    sector_lines: tuple[Anchor, Anchor]
    speed_trap: Anchor
    straight_mode: tuple[StraightModeZone, ...]
    overtake: OvertakePoints


def _anchor(text: str) -> Anchor:
    text = squash(text)
    found = _CORNER.search(text)
    if found is None:
        return Anchor(text=text, corner=None, offset_m=None)
    if found["on"]:  # "Exit T16", "Entry T11", "Apex T18", "Mid-T17", "T3 exit": on the corner
        return Anchor(text=text, corner=int(found["on"]), offset_m=0)
    sign = -1 if found["way"].lower() == "before" else 1
    return Anchor(text=text, corner=int(found["corner"]), offset_m=sign * int(found["metres"]))


def _sectors(text: str) -> tuple[float, tuple[float, float, float]]:
    lap = _LAP.search(text)
    lengths = [float(item["km"]) for item in _SECTOR_LENGTH.finditer(text)]
    if lap is None or len(lengths) != 3:
        raise DocumentParseError("circuit map: lap length or the three sector lengths not found")
    s3, s2, s1 = lengths
    if abs(s1 + s2 + s3 - float(lap["km"])) > _LAP_TOLERANCE_KM:
        raise DocumentParseError(f"circuit map: sectors {lengths} do not add up to the {lap['km']} km lap")
    return float(lap["km"]), (s1, s2, s3)


def _entries(block: str) -> list[str]:
    """The value lines that follow DETECTION, up to the first line that is not one."""
    joined = re.sub(r"/\s*\n\s*", "/ ", block)
    entries: list[str] = []
    for piece in re.split(r"\n|(?<=\d)-\s+", joined):
        line = re.sub(r"^-\s+", "", squash(piece))
        if not line:
            continue
        if not _ENTRY.match(line):
            break
        entries.append(line)
    return entries


def _grip(value: str) -> Anchor | None:
    return None if value.upper() == "N/A" else _anchor(value)


def _zones(text: str, entries: list[str]) -> tuple[tuple[StraightModeZone, ...], list[str]]:
    """Each zone's two values, and the entries left once they are taken."""
    found = ((item["name"], _INLINE_VALUE.findall(item["rest"])) for item in _ZONE.finditer(text))
    named = sorted(found, key=lambda item: int(item[0][1:]))  # Las Vegas prints A3 before A1
    open_count = sum(1 for _, inline in named if not inline)
    if len(entries) != 2 * open_count + 2 or any(len(inline) not in (0, 2) for _, inline in named):
        raise DocumentParseError("circuit map: zone values do not match the zones named")
    normal, low = iter(entries[:open_count]), iter(entries[open_count : 2 * open_count])
    pairs = [(name, *(inline or (next(normal), next(low)))) for name, inline in named]
    # A zone printed n/a for both grips has no opening to place, so it is left out.
    zones = tuple(
        StraightModeZone(name, _required(normal_grip), _grip(low_grip))
        for name, normal_grip, low_grip in pairs
        if (normal_grip.upper(), low_grip.upper()) != ("N/A", "N/A")
    )
    return zones, entries[2 * open_count :]


def _required(value: str) -> Anchor:
    anchor = _grip(value)
    if anchor is None:
        raise DocumentParseError("circuit map: a zone has no normal-grip opening")
    return anchor


def parse_circuit_map(text: str) -> CircuitMapNotes:
    """Read the circuit map note. Raises :class:`DocumentParseError` when any part does not read cleanly."""
    text = clean(text)
    lap_km, sectors_km = _sectors(text)
    lines = _LINES.search(text)
    block = _BLOCK.search(text)
    if lines is None or block is None:
        raise DocumentParseError("circuit map: speed trap, intermediates or overtake block not found")
    zones, (activation, detection) = _zones(text, _entries(block["block"]))
    return CircuitMapNotes(
        lap_km=lap_km,
        sectors_km=sectors_km,
        sector_lines=(_anchor(lines["i1"]), _anchor(lines["i2"])),
        speed_trap=_anchor(lines["trap"]),
        straight_mode=zones,
        # The note lists the activation point first, then detection: detection comes earlier in the lap.
        overtake=OvertakePoints(detection=_anchor(detection), activation=_anchor(activation)),
    )
