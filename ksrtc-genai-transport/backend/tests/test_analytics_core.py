from app.analytics import engine as E
from tests.helpers import analytics_data_from_csv, rows, DEMO


def test_overview_matches_csv_counts():
    d = analytics_data_from_csv()
    k = E.overview(d)["kpis"]
    assert k["total_routes"] == len(rows("routes.csv"))
    assert k["total_services"] == len(rows("services.csv"))
    assert k["total_stops"] == len(rows("stops.csv"))
    assert k["total_schedules"] == len(rows("schedules.csv"))
    assert k["service_types"] == len({r["service_type"] for r in rows("services.csv")})


def test_period_counts_sum_to_total():
    d = analytics_data_from_csv()
    rep = E.schedules_report(d)
    assert sum(p["count"] for p in rep["by_period"]) == len(d.schedules)
    assert sum(h["count"] for h in rep["by_hour"]) == len(d.schedules)
    assert sum(b["count"] for b in rep["duration_distribution"]) == len(d.schedules)
    assert rep["coverage"]["routes_pct"] == 100.0


def test_filters_reduce_results_and_empty_is_safe():
    d = analytics_data_from_csv()
    f = E.apply_filters(d, service_type="Airavat")
    assert 0 < len(f.schedules) < len(d.schedules)
    assert set(f.schedules["service_type"]) == {"Airavat"}
    empty = E.apply_filters(d, source="Nowhere")
    assert E.overview(empty)["kpis"]["total_routes"] == 0
    assert E.schedules_report(empty)["coverage"]["routes_pct"] == 0
    assert E.routes_report(empty)["table"] == []


def test_route_report_and_csv_export():
    d = analytics_data_from_csv()
    rep = E.routes_report(d)
    assert sum(b["count"] for b in rep["distance_distribution"]) == len(d.routes)
    assert sum(x["count"] for x in rep["by_destination"]) == len(d.routes)
    csv_text = E.export_csv("route_table", d)
    assert csv_text.splitlines()[0].startswith("route,source,destination")


def test_history_has_no_fabricated_series():
    rep = E.history_report(analytics_data_from_csv())
    assert rep["dataset_change_timeline"] == []
    assert rep["passenger_demand_available"] is False
