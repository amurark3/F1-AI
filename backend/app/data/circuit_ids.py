"""f1db circuit ids for Grand Prix names read off a remote calendar (OpenF1 / Jolpica).

A remote calendar names the Grand Prix, not f1db's circuit. The names below are
f1db's own ``grand_prix.full_name`` for the venues the current calendar uses.
Nothing is inferred from a Grand Prix's latest f1db race: f1db files the 2026
Bahrain Grand Prix under ``sepang``, so that rule would send round 1 to the wrong
circuit. A name that is not listed has no circuit, and the caller reports the
round as unavailable. Every id is checked against f1db in the tests.
"""

from __future__ import annotations

GRAND_PRIX_CIRCUIT: dict[str, str] = {
    "Australian Grand Prix": "melbourne",
    "Chinese Grand Prix": "shanghai",
    "Japanese Grand Prix": "suzuka",
    "Miami Grand Prix": "miami",
    "Canadian Grand Prix": "montreal",
    "Monaco Grand Prix": "monaco",
    "Barcelona-Catalunya Grand Prix": "catalunya",
    "Austrian Grand Prix": "spielberg",
    "British Grand Prix": "silverstone",
    "Belgian Grand Prix": "spa-francorchamps",
    "Hungarian Grand Prix": "hungaroring",
    "Dutch Grand Prix": "zandvoort",
    "Italian Grand Prix": "monza",
    "Spanish Grand Prix": "madring",
    "Azerbaijan Grand Prix": "baku",
    "Bahrain Grand Prix": "bahrain",
    "Singapore Grand Prix": "marina-bay",
    "United States Grand Prix": "austin",
    "Mexican Grand Prix": "mexico-city",
    "São Paulo Grand Prix": "interlagos",
    "Las Vegas Grand Prix": "las-vegas",
    "Qatar Grand Prix": "lusail",
    "Abu Dhabi Grand Prix": "yas-marina",
    "Saudi Arabian Grand Prix": "jeddah",
    "Emilia Romagna Grand Prix": "imola",
    "Portuguese Grand Prix": "portimao",
    "Turkish Grand Prix": "istanbul",
    "Malaysian Grand Prix": "sepang",
}


def circuit_for_grand_prix(name: str) -> str | None:
    """f1db's circuit id for the Grand Prix, or ``None`` when it is not in the table."""
    return GRAND_PRIX_CIRCUIT.get(name)
