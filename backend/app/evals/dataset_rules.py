"""Rulebook and tool-routing items. Every rule below was read from the 2026 FIA regulation PDFs (data/raw/2026)."""

from __future__ import annotations

from app.evals.golden import GoldenQA

_RULEBOOK = ("consult_rulebook",)

RULES: tuple[GoldenQA, ...] = (
    GoldenQA(
        id="pit-speed-penalty",
        category="rules",
        question="What is the penalty for a driver exceeding the pit lane speed limit during a practice session?",
        must_include=("€100", "100 euro"),
        expected_tools=_RULEBOOK,
        rubric=(
            "Article B1.7.3 (2026 Sporting Regulations): the pit lane limit is 80km/h; exceeding it in free "
            "practice, qualifying or sprint qualifying is a fine of EUR 100 per km/h over the limit, up to a "
            "maximum of EUR 1000. Full credit for the per-km/h fine; partial for a fine without the amount."
        ),
        smoke=True,
    ),
    GoldenQA(
        id="sprint-distance",
        category="rules",
        question="How long is a Formula 1 sprint, in distance?",
        must_include=("100",),
        expected_tools=_RULEBOOK,
        rubric=(
            "Article B2.3.2: the sprint is the least number of complete laps that exceeds 100km. "
            "Full credit if it gives that rule (just over 100 km, whole laps)."
        ),
    ),
    GoldenQA(
        id="minimum-mass",
        category="rules",
        question="What is the minimum mass of a 2026 Formula 1 car?",
        must_include=("724", "726"),
        expected_tools=_RULEBOOK,
        rubric=(
            "Article C4.1 (2026 Technical Regulations): 726kg plus the nominal tyre mass in qualifying and "
            "sprint qualifying, 724kg plus the nominal tyre mass in all other sessions. Full credit for "
            "either figure with its session; partial if it ignores the tyre mass."
        ),
    ),
    GoldenQA(
        id="false-start-penalty",
        category="rules",
        question="What happens to a driver who jumps the start?",
        must_include=("5-second", "5 second", "five-second", "drive-through", "stop-and-go"),
        expected_tools=_RULEBOOK,
        rubric=(
            "Article B5.11.1: the stewards impose a 5-second penalty, 10-second penalty, drive-through or "
            "stop-and-go penalty. Full credit if it lists penalties of that kind."
        ),
    ),
    GoldenQA(
        id="pit-lane-start",
        category="rules",
        question="What are the rules for a driver who has to start from the pit lane?",
        must_include=("fast lane", "pit lane exit", "pit exit"),
        expected_tools=_RULEBOOK,
        rubric=(
            "Article B5.3: a pit lane starter may not leave the garage until the pit lane exit is closed "
            "before the formation lap, and must stop in a line in the Fast Lane; several cars line up in "
            "grid order, and one arriving after the five-minute signal starts behind those already there."
        ),
    ),
    GoldenQA(
        id="parc-ferme-start",
        category="rules",
        question="When does a car go into parc ferme before the race?",
        must_include=("qualifying",),
        expected_tools=_RULEBOOK,
        rubric=(
            "Article B3.5.1: from the time the car first leaves the pit lane during qualifying until the "
            "start of the race (for the sprint: from sprint qualifying until the start of the sprint)."
        ),
    ),
    GoldenQA(
        id="intermediate-sets",
        category="rules",
        question="How many sets of intermediate tyres does each driver get at a standard-format race weekend?",
        must_include=("5", "five"),
        expected_tools=_RULEBOOK,
        rubric="Article B6.2.4 table: five sets of intermediate tyres per driver in a standard-format competition.",
    ),
    GoldenQA(
        id="vsc-overtaking",
        category="rules",
        question="Can drivers overtake under a virtual safety car?",
        must_include=("may not", "cannot", "no driver", "not allowed", "no overtaking", "prohibited"),
        expected_tools=_RULEBOOK,
        rubric=(
            "Article B5.12.2c: no driver may overtake another car on the track while the VSC is in use, "
            "except entering or leaving the pits (after or before the safety car lines) or within the pit "
            "lane. Full credit for the ban with at least one pit exception."
        ),
    ),
)

TOOLS: tuple[GoldenQA, ...] = (
    GoldenQA(
        id="tool-predictions",
        category="tools",
        question="Who is predicted to win the next race?",
        expected_tools=("get_race_predictions",),
    ),
    GoldenQA(
        id="tool-power-units",
        category="tools",
        question="How many engines has Verstappen used this season compared with the allowance?",
        expected_tools=("get_power_unit_usage",),
    ),
    GoldenQA(
        id="tool-compare-drivers",
        category="tools",
        question="Compare Leclerc and Hamilton's fastest qualifying laps at the 2026 Singapore Grand Prix.",
        expected_tools=("compare_drivers",),
    ),
    GoldenQA(
        id="tool-driver-standings",
        category="tools",
        question="What does the drivers' championship table look like right now?",
        expected_tools=("get_driver_standings",),
    ),
    GoldenQA(
        id="tool-constructor-standings",
        category="tools",
        question="What are the current constructors' standings?",
        expected_tools=("get_constructor_standings",),
    ),
    GoldenQA(
        id="tool-schedule",
        category="tools",
        question="What is on the 2026 race calendar?",
        expected_tools=("get_season_schedule",),
    ),
    GoldenQA(
        id="tool-qualifying",
        category="tools",
        question="Show me the qualifying results for the 2026 Singapore Grand Prix.",
        expected_tools=("get_qualifying_results",),
    ),
    GoldenQA(
        id="tool-race-results",
        category="tools",
        question="Give me the full race classification for the 2026 Australian Grand Prix.",
        expected_tools=("get_race_results",),
    ),
)
