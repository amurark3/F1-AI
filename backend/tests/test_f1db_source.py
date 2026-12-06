"""Tests for f1db dataset freshness (app.data.f1db_source).

The behaviour under test: the serving path tracks the newest f1db release on its
own. The regression that motivated this module left production on a release cut
before the Hungarian GP — the standings page served round-10 points for four
weeks while every cold start faithfully re-downloaded the same stale snapshot,
because the only code that ever asked GitHub for a newer release lived in the
weekly model-retraining job and threw its download away on a CI runner.
"""

import io
import zipfile

import pytest
import requests

from app.data import f1db_source


def zip_bytes(payload: bytes = b"sqlite-dataset") -> bytes:
    """Build a zip archive shaped like an f1db release asset."""
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("f1db.db", payload)
    return buffer.getvalue()


RELEASE_PAGE = "https://github.com/f1db/f1db/releases"


class FakeResponse:
    def __init__(
        self,
        content: bytes = b"",
        payload: dict | None = None,
        status_code: int = 200,
        headers: dict | None = None,
    ):
        self.content = content
        self._payload = payload or {}
        self.status_code = status_code
        self.headers = headers or {}

    def raise_for_status(self) -> None:
        return None

    def __enter__(self):
        return self

    def __exit__(self, *_exc):
        return False

    def iter_content(self, chunk_size: int = 1):
        for start in range(0, len(self.content), chunk_size):
            yield self.content[start : start + chunk_size]

    def json(self) -> dict:
        return self._payload


def redirect_to(location: str) -> FakeResponse:
    """The release page's answer: a 302 pointing at the newest tag."""
    return FakeResponse(status_code=302, headers={"Location": location})


@pytest.fixture
def dataset(tmp_path, monkeypatch):
    """Point the module at a scratch dataset path with no throttle carry-over."""
    db_path = tmp_path / "f1db.db"
    monkeypatch.setattr(f1db_source, "DB_PATH", db_path)
    monkeypatch.setattr(f1db_source, "VERSION_PATH", tmp_path / "f1db.db.version")
    monkeypatch.setattr(f1db_source, "F1DB_VERSION", "")
    monkeypatch.setattr(f1db_source, "_last_check_at", None)
    monkeypatch.setattr(f1db_source, "_last_outcome", None)
    return db_path


def install(dataset_path, version: str, payload: bytes = b"old-dataset") -> None:
    """Put a dataset of ``version`` on disk, as a previous refresh would leave it."""
    dataset_path.write_bytes(payload)
    f1db_source.VERSION_PATH.write_text(version)


def fake_github(
    monkeypatch,
    *,
    latest: str | None = None,
    api_latest: str | None = None,
    asset: bytes | None = None,
    redirect: FakeResponse | None = None,
):
    """Stub the release-page redirect, the releases API and the asset download.

    ``latest`` is what the release page redirects to; ``None`` makes that lookup
    fail. ``api_latest`` is what the releases API reports; ``None`` (the default)
    makes it fail too, standing in for the rate limit Render's shared egress IPs
    run into. Both ``None`` is GitHub being unreachable. ``redirect`` overrides
    the release page's response outright, for malformed answers.
    """
    calls: list[str] = []

    def _head(url, **_kwargs):
        calls.append(url)
        if redirect is not None:
            return redirect
        if latest is None:
            raise requests.ConnectionError("github unreachable")
        return redirect_to(f"{RELEASE_PAGE}/tag/{latest}")

    def _get(url, **_kwargs):
        calls.append(url)
        if url == f1db_source.F1DB_RELEASES_API:
            if api_latest is None:
                raise requests.HTTPError("403 API rate limit exceeded")
            return FakeResponse(payload={"tag_name": api_latest})
        if asset is None:
            raise RuntimeError("download failed")
        return FakeResponse(content=asset)

    monkeypatch.setattr(f1db_source.requests, "head", _head)
    monkeypatch.setattr(f1db_source.requests, "get", _get)
    return calls


# ---------------------------------------------------------------------------
# Which release should we be on?
# ---------------------------------------------------------------------------


def test_installed_version_is_none_without_a_dataset(dataset):
    assert f1db_source.installed_version() is None


def test_installed_version_is_none_when_the_stamp_is_missing(dataset):
    dataset.write_bytes(b"dataset from before version stamps existed")

    assert f1db_source.installed_version() is None


def test_installed_version_reads_the_stamp(dataset):
    install(dataset, "v2026.11.0")

    assert f1db_source.installed_version() == "v2026.11.0"


def test_target_is_the_newest_release_by_default(dataset, monkeypatch):
    fake_github(monkeypatch, latest="v2026.12.0")

    assert f1db_source.target_version() == "v2026.12.0"


def test_pin_overrides_the_newest_release(dataset, monkeypatch):
    monkeypatch.setattr(f1db_source, "F1DB_VERSION", "v2026.9.0")
    calls = fake_github(monkeypatch, latest="v2026.12.0")

    assert f1db_source.target_version() == "v2026.9.0"
    assert calls == [], "a pinned dataset has no reason to ask GitHub anything"


def test_unreachable_github_keeps_the_installed_release(dataset, monkeypatch):
    install(dataset, "v2026.11.0")
    fake_github(monkeypatch, latest=None)

    assert f1db_source.target_version() == "v2026.11.0"


def test_unreachable_github_with_no_dataset_uses_the_fallback(dataset, monkeypatch):
    fake_github(monkeypatch, latest=None)

    assert f1db_source.target_version() == f1db_source.FALLBACK_F1DB_VERSION


# ---------------------------------------------------------------------------
# Finding the newest release
#
# Production sat on the hardcoded fallback for five rounds because the only
# lookup was the REST API, whose unauthenticated limit (60/hour per IP) Render's
# shared egress addresses exhaust on their own. The release page's redirect is
# not metered against that limit, so it is asked first.
# ---------------------------------------------------------------------------


def test_the_newest_release_is_read_from_the_release_page_redirect(dataset, monkeypatch):
    calls = fake_github(monkeypatch, latest="v2026.16.1", api_latest="v2026.15.0")

    assert f1db_source.latest_release_version() == "v2026.16.1"
    assert calls == [f1db_source.F1DB_LATEST_RELEASE_URL], "the API is only a backup"


def test_a_failed_redirect_falls_back_to_the_releases_api(dataset, monkeypatch):
    fake_github(monkeypatch, latest=None, api_latest="v2026.16.1")

    assert f1db_source.latest_release_version() == "v2026.16.1"


def test_a_response_that_is_not_a_redirect_falls_back_to_the_releases_api(dataset, monkeypatch):
    fake_github(
        monkeypatch,
        api_latest="v2026.16.1",
        redirect=FakeResponse(status_code=429),
    )

    assert f1db_source.latest_release_version() == "v2026.16.1"


@pytest.mark.parametrize(
    "location",
    [
        f"{RELEASE_PAGE}/tag/",
        f"{RELEASE_PAGE}/tag/v2026.16.1/../../evil",
        f"{RELEASE_PAGE}/tag/v2026.16.1?next=elsewhere",
        "https://github.com/login",
    ],
)
def test_a_redirect_without_a_usable_tag_is_not_trusted(dataset, monkeypatch, location):
    """The tag is spliced into a download URL and a file on disk — validate it."""
    fake_github(monkeypatch, redirect=redirect_to(location))

    assert f1db_source.latest_release_version() == ""


def test_a_malformed_tag_from_the_api_is_not_trusted(dataset, monkeypatch):
    fake_github(monkeypatch, latest=None, api_latest="../v2026.16.1")

    assert f1db_source.latest_release_version() == ""


# ---------------------------------------------------------------------------
# Syncing
# ---------------------------------------------------------------------------


def test_sync_downloads_when_there_is_no_dataset(dataset, monkeypatch):
    fake_github(monkeypatch, latest="v2026.12.0", asset=zip_bytes(b"fresh"))

    outcome = f1db_source.sync_to_latest()

    assert outcome.updated is True
    assert outcome.version == "v2026.12.0"
    assert dataset.read_bytes() == b"fresh"
    assert f1db_source.installed_version() == "v2026.12.0"


def test_sync_replaces_a_dataset_from_an_older_release(dataset, monkeypatch):
    install(dataset, "v2026.10.0")
    fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes(b"with-hungary"))

    outcome = f1db_source.sync_to_latest()

    assert outcome.updated is True
    assert dataset.read_bytes() == b"with-hungary"
    assert f1db_source.installed_version() == "v2026.11.0"


def test_sync_is_a_no_op_when_already_on_the_newest_release(dataset, monkeypatch):
    install(dataset, "v2026.11.0", payload=b"untouched")
    fake_github(monkeypatch, latest="v2026.11.0")  # no asset — must not download

    outcome = f1db_source.sync_to_latest()

    assert outcome.updated is False
    assert dataset.read_bytes() == b"untouched"


def test_sync_adopts_an_unstamped_dataset_once(dataset, monkeypatch):
    dataset.write_bytes(b"dataset from before version stamps existed")
    fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes(b"stamped"))

    outcome = f1db_source.sync_to_latest()

    assert outcome.updated is True
    assert f1db_source.installed_version() == "v2026.11.0"


def test_a_failed_download_keeps_the_previous_dataset_serving(dataset, monkeypatch):
    install(dataset, "v2026.10.0", payload=b"stale-but-usable")
    fake_github(monkeypatch, latest="v2026.11.0", asset=None)

    outcome = f1db_source.sync_to_latest()

    assert outcome.updated is False
    assert dataset.read_bytes() == b"stale-but-usable"
    assert f1db_source.installed_version() == "v2026.10.0"
    assert "download failed" in outcome.reason


def test_a_failed_download_is_not_reported_as_up_to_date(dataset, monkeypatch):
    install(dataset, "v2026.10.0")
    fake_github(monkeypatch, latest="v2026.11.0", asset=None)

    outcome = f1db_source.sync_to_latest()

    assert outcome.latest == "v2026.11.0"
    assert outcome.up_to_date is False


# ---------------------------------------------------------------------------
# A failed release check must say so
#
# It used to resolve to the installed release and report "already on the
# newest release" — which is how a server stranded on the fallback described
# itself as current on every check for five rounds.
# ---------------------------------------------------------------------------


def test_a_failed_release_check_is_not_reported_as_current(dataset, monkeypatch):
    install(dataset, "v2026.11.0", payload=b"untouched")
    fake_github(monkeypatch, latest=None)

    outcome = f1db_source.sync_to_latest()

    assert outcome.updated is False
    assert outcome.version == "v2026.11.0"
    assert outcome.latest is None
    assert outcome.up_to_date is False
    assert "release check failed" in outcome.reason
    assert "newest" not in outcome.reason
    assert dataset.read_bytes() == b"untouched"


def test_a_failed_check_on_an_empty_disk_says_the_fallback_was_installed(dataset, monkeypatch):
    fallback = f1db_source.FALLBACK_F1DB_VERSION
    fake_github(monkeypatch, latest=None, asset=zip_bytes(b"fallback"))

    outcome = f1db_source.sync_to_latest()

    assert outcome.updated is True
    assert outcome.version == fallback
    assert outcome.up_to_date is False
    assert "release check failed" in outcome.reason
    assert fallback in outcome.reason


def test_a_successful_check_is_up_to_date(dataset, monkeypatch):
    install(dataset, "v2026.16.1")
    fake_github(monkeypatch, latest="v2026.16.1")

    outcome = f1db_source.sync_to_latest()

    assert outcome.latest == "v2026.16.1"
    assert outcome.up_to_date is True


def test_a_pinned_release_counts_as_up_to_date(dataset, monkeypatch):
    monkeypatch.setattr(f1db_source, "F1DB_VERSION", "v2026.9.0")
    install(dataset, "v2026.9.0")
    fake_github(monkeypatch, latest="v2026.16.1")

    assert f1db_source.sync_to_latest().up_to_date is True


# ---------------------------------------------------------------------------
# The last check is kept for /api/ready
# ---------------------------------------------------------------------------


def test_no_outcome_is_recorded_before_the_first_check(dataset):
    assert f1db_source.last_sync_outcome() is None


def test_the_last_check_is_recorded_with_its_time(dataset, monkeypatch):
    install(dataset, "v2026.11.0")
    fake_github(monkeypatch, latest=None)

    returned = f1db_source.sync_to_latest()
    recorded = f1db_source.last_sync_outcome()

    assert recorded == returned
    assert recorded.checked_at is not None
    assert recorded.as_dict() == {
        "version": "v2026.11.0",
        "latest": None,
        "up_to_date": False,
        "updated": False,
        "reason": "release check failed, kept v2026.11.0",
        "checked_at": recorded.checked_at,
    }


def test_a_throttled_call_does_not_overwrite_the_last_check(dataset, monkeypatch):
    install(dataset, "v2026.11.0")
    fake_github(monkeypatch, latest=None)

    first = f1db_source.sync_to_latest()
    throttled = f1db_source.sync_to_latest()

    assert throttled.reason == "checked recently"
    assert f1db_source.last_sync_outcome() == first


def test_a_failed_download_with_no_dataset_raises(dataset, monkeypatch):
    fake_github(monkeypatch, latest="v2026.11.0", asset=None)

    with pytest.raises(RuntimeError):
        f1db_source.sync_to_latest()


def test_repeat_syncs_are_throttled(dataset, monkeypatch):
    install(dataset, "v2026.11.0")
    calls = fake_github(monkeypatch, latest="v2026.11.0")

    f1db_source.sync_to_latest()
    f1db_source.sync_to_latest()

    assert len(calls) == 1, "the second call is inside the check interval"


def test_forcing_a_sync_bypasses_the_throttle(dataset, monkeypatch):
    install(dataset, "v2026.11.0")
    calls = fake_github(monkeypatch, latest="v2026.11.0")

    f1db_source.sync_to_latest()
    f1db_source.sync_to_latest(force=True)

    assert len(calls) == 2


def test_the_first_sync_of_a_process_is_never_throttled(dataset, monkeypatch):
    """Uptime is not a release check.

    ``time.monotonic()`` counts from system boot, so on a machine that booted
    less than the check interval ago every reading is small. A throttle that
    treats "no check yet" as a timestamp of zero therefore concludes the process
    just checked and skips the boot sync — silently, and for the first hour of
    the container's life. CI runners boot seconds before the suite runs, which is
    where this first showed up; a Render container restarting onto a persistent
    disk that already holds a dataset is the same shape, and there it serves a
    stale release instead.
    """
    monkeypatch.setattr(f1db_source.time, "monotonic", lambda: 5.0)
    install(dataset, "v2026.10.0")
    calls = fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes(b"with-hungary"))

    outcome = f1db_source.sync_to_latest()

    assert outcome.updated is True, "a fresh process must check before it throttles"
    assert f1db_source.F1DB_LATEST_RELEASE_URL in calls


def test_a_missing_dataset_is_never_throttled(dataset, monkeypatch):
    """Throttling a server that has no data at all would strand it."""
    fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes())
    monkeypatch.setattr(f1db_source, "_last_check_at", 1e9)

    assert f1db_source.sync_to_latest().updated is True


# ---------------------------------------------------------------------------
# Refresh mechanics
# ---------------------------------------------------------------------------


def test_refresh_leaves_no_temporary_files_behind(dataset, monkeypatch):
    fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes())

    f1db_source.sync_to_latest()

    assert sorted(path.name for path in dataset.parent.iterdir()) == [
        "f1db.db",
        "f1db.db.version",
    ]


def test_a_failed_refresh_leaves_no_temporary_files_behind(dataset, monkeypatch):
    install(dataset, "v2026.10.0")
    fake_github(monkeypatch, latest="v2026.11.0", asset=None)

    f1db_source.sync_to_latest()

    assert sorted(path.name for path in dataset.parent.iterdir()) == [
        "f1db.db",
        "f1db.db.version",
    ]


def test_refresh_rejects_an_archive_with_no_database(dataset, monkeypatch):
    empty = io.BytesIO()
    with zipfile.ZipFile(empty, "w") as archive:
        archive.writestr("README.md", "no database here")
    fake_github(monkeypatch, latest="v2026.11.0", asset=empty.getvalue())

    with pytest.raises(ValueError, match=r"No \.db file found"):
        f1db_source.refresh_f1db("v2026.11.0")

    assert not dataset.exists()


def test_ensure_db_downloads_only_when_the_file_is_missing(dataset, monkeypatch):
    install(dataset, "v2026.10.0")
    calls = fake_github(monkeypatch, latest="v2026.12.0")

    assert f1db_source.ensure_db() == dataset
    assert calls == [], "ensure_db is on the connect() hot path — no network there"


def test_ensure_db_fetches_a_missing_dataset(dataset, monkeypatch):
    fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes(b"fetched"))

    assert f1db_source.ensure_db().read_bytes() == b"fetched"


# ---------------------------------------------------------------------------
# Hardening: fixed reasons, size caps, pinned tag validation
# ---------------------------------------------------------------------------


def test_ready_never_echoes_an_exception(dataset, monkeypatch):
    install(dataset, "v2026.10.0")
    fake_github(monkeypatch, latest="v2026.11.0", asset=None)

    outcome = f1db_source.sync_to_latest()

    assert outcome.reason == "download failed, kept v2026.10.0"
    assert "RuntimeError" not in str(outcome.as_dict())


def test_a_corrupt_archive_reports_a_fixed_reason(dataset, monkeypatch):
    install(dataset, "v2026.10.0")
    fake_github(monkeypatch, latest="v2026.11.0", asset=b"not a zip")

    outcome = f1db_source.sync_to_latest()

    assert outcome.reason == "archive invalid, kept v2026.10.0"


def test_an_oversized_release_is_refused(dataset, monkeypatch):
    fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes(b"x" * 500))
    monkeypatch.setattr(f1db_source, "F1DB_MAX_ZIP_BYTES", 100)

    with pytest.raises(ValueError, match="too large"):
        f1db_source.refresh_f1db("v2026.11.0")

    assert not dataset.exists()


def test_an_oversized_database_member_is_refused(dataset, monkeypatch):
    fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes(b"x" * 500))
    monkeypatch.setattr(f1db_source, "F1DB_MAX_DB_BYTES", 100)

    with pytest.raises(ValueError, match="too large"):
        f1db_source.refresh_f1db("v2026.11.0")

    assert not dataset.exists()
    assert not list(dataset.parent.glob("*.incoming*"))


def test_a_bad_pinned_version_is_refused(dataset, monkeypatch):
    calls = fake_github(monkeypatch, latest="v2026.11.0", asset=zip_bytes())
    monkeypatch.setattr(f1db_source, "F1DB_VERSION", "../evil?x=1")

    assert f1db_source.target_version() == "v2026.11.0"
    assert f1db_source.F1DB_LATEST_RELEASE_URL in calls
