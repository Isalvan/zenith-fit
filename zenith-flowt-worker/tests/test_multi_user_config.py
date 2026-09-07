import json
from unittest.mock import MagicMock, patch

import src.config as config_module
from main import phase_2_evaluate
from src.config import validate_config
from src.types import EvaluationResult


def test_load_config_migrates_legacy_user_id_to_both_projects(tmp_path, monkeypatch):
    config_path = tmp_path / "config.json"
    config_path.write_text(json.dumps({
        "user_id": "legacy_uid",
        "source_hucha_id": "source",
        "target_hucha_id": "target",
    }), encoding="utf-8")
    monkeypatch.setattr(config_module, "CONFIG_FILE", config_path)

    loaded = config_module.load_config()

    assert loaded["zenith_user_id"] == "legacy_uid"
    assert loaded["flowt_user_id"] == "legacy_uid"


def test_validate_config_accepts_different_zenith_and_flowt_uids():
    assert validate_config({
        "zenith_user_id": "zenith_uid",
        "flowt_user_id": "flowt_uid",
        "source_hucha_id": "source",
        "target_hucha_id": "target",
        "penalty_amount": 10,
        "lookback_days": 30,
        "plan_effective_from": "2026-07-27",
    }) is True


def test_phase_2_reads_each_firebase_project_with_its_own_uid():
    flowt_service = MagicMock()
    zenith_service = MagicMock()
    weekly_plan = {"1": "routine"}
    zenith_service.get_weekly_plan.return_value = weekly_plan
    zenith_service.get_user_workouts.return_value = []
    flowt_service.get_audited_dates.return_value = {}

    empty_result = EvaluationResult(
        completed=[], penalized=[], legacy_backfills=[], warnings=[], errors=[], ambiguous_workouts=[]
    )
    config = {
        "zenith_user_id": "RVnlkOwSrnSYnjyPtbrYtldtaTD2",
        "flowt_user_id": "uWt8uACHBWaCywQWxRtaxR7AbI52",
        "plan_effective_from": "2026-07-27",
    }

    with patch("main.evaluate_workouts", return_value=empty_result):
        result, error_code = phase_2_evaluate(
            config, flowt_service, zenith_service, lookback_days=30, ignore_min_date=False
        )

    assert error_code == 0
    assert result is empty_result
    zenith_service.get_weekly_plan.assert_called_once_with(config["zenith_user_id"])
    assert zenith_service.get_user_workouts.call_args.args[0] == config["zenith_user_id"]
    flowt_service.get_audited_dates.assert_called_once_with(config["flowt_user_id"])
