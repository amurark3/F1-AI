"""Labelled rulebook retrieval cases.

Every article id below is a heading read from the 2026 FIA F1 Regulations PDFs in
``data/raw/2026`` (Section B Sporting, Section C Technical). A hit counts when it
cites the article or one of its sub-articles.
"""

from __future__ import annotations

from dataclasses import dataclass

YEAR = 2026


@dataclass(frozen=True)
class RetrievalCase:
    query: str
    year: int
    article_ids: tuple[str, ...]


def _case(query: str, *article_ids: str) -> RetrievalCase:
    return RetrievalCase(query, YEAR, article_ids)


retrieval_set: tuple[RetrievalCase, ...] = (
    _case("When is the safety car deployed and how do cars restart behind it?", "B5.13"),
    _case("How does a virtual safety car work?", "B5.12"),
    _case("What is the penalty for a false start?", "B5.11"),
    _case("What happens when a race is suspended with a red flag?", "B5.14"),
    _case("How is a race restarted after a suspension?", "B5.15"),
    _case("How does the grid procedure work before the formation lap?", "B5.5"),
    _case("What is the start procedure and what happens on an aborted start?", "B5.7", "B5.8"),
    _case("How does a driver start from the pit lane?", "B5.3"),
    _case("What are the rules for the finish of a race?", "B5.16"),
    _case("How does sprint qualifying work?", "B2.2"),
    _case("How long is the sprint session and what is its distance?", "B2.3"),
    _case("How is the starting grid for the race decided?", "B2.4", "B2.5.4"),
    _case("How are penalties served and what types can the stewards give?", "B1.10"),
    _case("Can a driver appeal a stewards penalty?", "B1.10.6", "B1.11"),
    _case("What is the speed limit and what are the rules in the pit lane?", "B1.7"),
    _case("When is a car in parc ferme before the race?", "B3.5"),
    _case("When can a car be weighed and disqualified for being underweight?", "B3.2"),
    _case("How many tyres is each driver allocated for a weekend?", "B6.2"),
    _case("What is the minimum mass of the car?", "C4.1"),
    _case("Is ballast allowed and how must it be fitted?", "C4.3"),
    _case("How much energy can the ERS recover and deploy?", "C5.2", "C5.17"),
    _case("What are the rules for refuelling?", "C6.4", "B1.6.9"),
    _case("What are the rules for driver adjustable bodywork such as active aero?", "B7.1"),
    _case("What are the energy deployment limitations during a lap?", "B7.2"),
    _case("What must the cockpit opening look like?", "C12.5"),
)
