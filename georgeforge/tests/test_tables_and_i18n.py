"""Tests for server-side DataTables 2 orders API, inline order updates, icons, and i18n."""

# Standard Library
import csv
import io
import json
import re
from datetime import date, datetime
from datetime import timezone as dt_timezone
from decimal import Decimal
from pathlib import Path
from unittest.mock import patch

# Django
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from django.utils.translation import override

# Alliance Auth
from allianceauth.authentication.models import CharacterOwnership
from allianceauth.tests.auth_utils import AuthUtils

# Alliance Auth (External Libs)
from eve_sde.models import ItemCategory, ItemGroup, ItemType, SolarSystem

# George Forge
from georgeforge.models import DeliverySystem, ForSale, Order
from georgeforge.templatetags.georgeforge_extras import (
    evetype_icon,
    evetype_icon_url,
    evetype_pip_url,
)
from georgeforge.views import CHECKOUT_SESSION_KEY


def _create_base_fixtures():
    """Create shared EVE SDE items, systems, delivery systems, and users."""
    category = ItemCategory.objects.create(id=6, name="Ship")
    group_cruiser = ItemGroup.objects.create(
        id=26, name="Cruiser", category=category, published=1
    )
    group_frigate = ItemGroup.objects.create(
        id=25, name="Frigate", category=category, published=1
    )

    type_caracal = ItemType.objects.create(
        id=621,
        name="Caracal",
        group=group_cruiser,
        published=1,
        meta_group_id_raw=1,
    )
    type_cerberus = ItemType.objects.create(
        id=11993,
        name="Cerberus",
        group=group_cruiser,
        published=1,
        meta_group_id_raw=2,
    )
    type_rifter = ItemType.objects.create(
        id=587,
        name="Rifter",
        group=group_frigate,
        published=1,
        meta_group_id_raw=None,
    )

    sys_jita = SolarSystem.objects.create(id=30000142, name="Jita")
    sys_amarr = SolarSystem.objects.create(id=30002187, name="Amarr")
    sys_dodixie = SolarSystem.objects.create(id=30002659, name="Dodixie")

    ds_jita = DeliverySystem.objects.create(
        system=sys_jita, friendly_name="4-4 Hub", enabled=True
    )
    ds_amarr = DeliverySystem.objects.create(
        system=sys_amarr, friendly_name="Emperor Family", enabled=True
    )
    ds_dodixie = DeliverySystem.objects.create(
        system=sys_dodixie, friendly_name="Disabled Hub", enabled=False
    )

    buyer = AuthUtils.create_user("buyer_user", disconnect_signals=True)
    AuthUtils.add_main_character_2(
        buyer,
        "Pilot Alpha",
        1001,
        corp_id=2001,
        corp_name="Test Corp",
        disconnect_signals=True,
    )
    AuthUtils.add_permission_to_user_by_name("georgeforge.place_order", buyer)

    other_buyer = AuthUtils.create_user("other_buyer", disconnect_signals=True)
    AuthUtils.add_main_character_2(
        other_buyer,
        "Pilot Bravo",
        1002,
        corp_id=2001,
        corp_name="Test Corp",
        disconnect_signals=True,
    )
    AuthUtils.add_permission_to_user_by_name("georgeforge.place_order", other_buyer)

    no_char_buyer = AuthUtils.create_user("no_main_char_user", disconnect_signals=True)
    AuthUtils.add_permission_to_user_by_name("georgeforge.place_order", no_char_buyer)

    manager = AuthUtils.create_user("manager_user", disconnect_signals=True)
    AuthUtils.add_main_character_2(
        manager,
        "Manager Prime",
        1003,
        corp_id=2001,
        corp_name="Test Corp",
        disconnect_signals=True,
    )
    AuthUtils.add_permission_to_user_by_name("georgeforge.place_order", manager)
    AuthUtils.add_permission_to_user_by_name("georgeforge.manage_store", manager)

    unprivileged = AuthUtils.create_user("no_perm_user", disconnect_signals=True)
    AuthUtils.add_main_character_2(
        unprivileged,
        "Pilot Unpriv",
        1004,
        corp_id=2001,
        corp_name="Test Corp",
        disconnect_signals=True,
    )

    return {
        "types": {
            "caracal": type_caracal,
            "cerberus": type_cerberus,
            "rifter": type_rifter,
        },
        "systems": {
            "jita": sys_jita,
            "amarr": sys_amarr,
            "dodixie": sys_dodixie,
        },
        "delivery_systems": {
            "jita": ds_jita,
            "amarr": ds_amarr,
            "dodixie": ds_dodixie,
        },
        "users": {
            "buyer": buyer,
            "other_buyer": other_buyer,
            "no_char_buyer": no_char_buyer,
            "manager": manager,
            "unprivileged": unprivileged,
        },
    }


class OrdersDataApiTests(TestCase):
    """Tests for the server-side DataTables 2 orders_data JSON endpoint."""

    @classmethod
    def setUpTestData(cls):
        fixtures = _create_base_fixtures()
        cls.types = fixtures["types"]
        cls.systems = fixtures["systems"]
        cls.delivery_systems = fixtures["delivery_systems"]
        cls.users = fixtures["users"]
        cls.url = reverse("georgeforge:orders_data")

        cls.order_buyer_pending = Order.objects.create(
            user=cls.users["buyer"],
            price=Decimal("10000000.00"),
            totalcost=Decimal("20000000.00"),
            deposit=Decimal("5000000.00"),
            paid=Decimal("1000000.00"),
            eve_type=cls.types["caracal"],
            quantity=2,
            notes="Urgent fleet hull",
            deliverysystem=cls.systems["jita"],
            status=Order.OrderStatus.PENDING,
            cart_session_id="sess-1",
            estimated_delivery_date="2026-06-01",
        )
        cls.order_buyer_building = Order.objects.create(
            user=cls.users["buyer"],
            price=Decimal("200000000.00"),
            totalcost=Decimal("200000000.00"),
            deposit=Decimal("50000000.00"),
            paid=Decimal("50000000.00"),
            eve_type=cls.types["cerberus"],
            quantity=1,
            notes="Fitted doctrine ship",
            deliverysystem=cls.systems["amarr"],
            status=Order.OrderStatus.BUILDING_HULL,
            cart_session_id="sess-2",
            estimated_delivery_date="2026-06-15",
        )
        cls.order_buyer_delivered = Order.objects.create(
            user=cls.users["buyer"],
            price=Decimal("500000.00"),
            totalcost=Decimal("2500000.00"),
            deposit=Decimal("0.00"),
            paid=Decimal("2500000.00"),
            eve_type=cls.types["rifter"],
            quantity=5,
            notes="Done deal",
            deliverysystem=cls.systems["jita"],
            status=Order.OrderStatus.DELIVERED,
            cart_session_id="sess-3",
            estimated_delivery_date="2026-05-01",
        )
        cls.order_other_active = Order.objects.create(
            user=cls.users["other_buyer"],
            price=Decimal("15000000.00"),
            totalcost=Decimal("45000000.00"),
            deposit=Decimal("10000000.00"),
            paid=Decimal("5000000.00"),
            eve_type=cls.types["caracal"],
            quantity=3,
            notes="Special secret note xyz",
            deliverysystem=cls.systems["amarr"],
            status=Order.OrderStatus.BUILDING_PARTS,
            cart_session_id="sess-4",
            estimated_delivery_date="",
        )
        cls.order_other_rejected = Order.objects.create(
            user=cls.users["other_buyer"],
            price=Decimal("15000000.00"),
            totalcost=Decimal("15000000.00"),
            deposit=Decimal("0.00"),
            paid=Decimal("0.00"),
            eve_type=cls.types["rifter"],
            quantity=1,
            notes="Cancelled order",
            deliverysystem=cls.systems["jita"],
            status=Order.OrderStatus.REJECTED,
            cart_session_id="sess-5",
            estimated_delivery_date="",
        )
        cls.order_no_char = Order.objects.create(
            user=cls.users["no_char_buyer"],
            price=Decimal("1000000.00"),
            totalcost=Decimal("4000000.00"),
            deposit=Decimal("0.00"),
            paid=Decimal("0.00"),
            eve_type=cls.types["rifter"],
            quantity=4,
            notes="No main character order",
            deliverysystem=cls.systems["jita"],
            status=Order.OrderStatus.AWAITING_DEPOSIT,
            cart_session_id="sess-6",
            estimated_delivery_date="",
        )

    def test_unauthenticated_redirected(self):
        response = self.client.get(self.url, {"scope": "mine", "bucket": "active"})
        self.assertEqual(response.status_code, 302)

    def test_permissions_enforced(self):
        self.client.force_login(self.users["unprivileged"])
        resp_mine = self.client.get(self.url, {"scope": "mine", "bucket": "active"})
        self.assertEqual(resp_mine.status_code, 403)

        self.client.force_login(self.users["buyer"])
        resp_all = self.client.get(self.url, {"scope": "all", "bucket": "active"})
        self.assertEqual(resp_all.status_code, 403)

    def test_invalid_scope_or_bucket_returns_400(self):
        self.client.force_login(self.users["manager"])
        self.assertEqual(
            self.client.get(
                self.url, {"scope": "invalid", "bucket": "active"}
            ).status_code,
            400,
        )
        self.assertEqual(
            self.client.get(
                self.url, {"scope": "all", "bucket": "invalid"}
            ).status_code,
            400,
        )

    def test_scope_mine_only_returns_requesting_users_orders(self):
        self.client.force_login(self.users["buyer"])
        response = self.client.get(self.url, {"scope": "mine", "bucket": "active"})
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        returned_ids = {row["id"] for row in payload["data"]}
        self.assertEqual(
            returned_ids,
            {self.order_buyer_pending.id, self.order_buyer_building.id},
        )
        self.assertNotIn(self.order_other_active.id, returned_ids)
        self.assertNotIn(self.order_no_char.id, returned_ids)

    def test_bucket_active_and_completed_filtering(self):
        self.client.force_login(self.users["manager"])

        active_resp = self.client.get(self.url, {"scope": "all", "bucket": "active"})
        self.assertEqual(active_resp.status_code, 200)
        active_data = active_resp.json()["data"]
        self.assertTrue(len(active_data) > 0)
        for row in active_data:
            self.assertLess(row["status"], Order.OrderStatus.DELIVERED)

        completed_resp = self.client.get(
            self.url, {"scope": "all", "bucket": "completed"}
        )
        self.assertEqual(completed_resp.status_code, 200)
        completed_data = completed_resp.json()["data"]
        self.assertEqual(
            {row["id"] for row in completed_data},
            {self.order_buyer_delivered.id, self.order_other_rejected.id},
        )
        for row in completed_data:
            self.assertGreaterEqual(row["status"], Order.OrderStatus.DELIVERED)

    def test_pagination_and_length_clamping(self):
        self.client.force_login(self.users["manager"])

        # There are 4 active orders total in setUpTestData.
        resp_page1 = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "draw": 3, "start": 0, "length": 2},
        )
        p1 = resp_page1.json()
        self.assertEqual(p1["draw"], 3)
        self.assertEqual(p1["recordsTotal"], 4)
        self.assertEqual(p1["recordsFiltered"], 4)
        self.assertEqual(len(p1["data"]), 2)

        resp_page2 = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "start": 2, "length": 2},
        )
        p2 = resp_page2.json()
        self.assertEqual(len(p2["data"]), 2)
        self.assertEqual(
            {r["id"] for r in p1["data"]}.intersection({r["id"] for r in p2["data"]}),
            set(),
        )

        # Clamping: length=-1 and length=0 clamp to 1; length=500 clamps to 100.
        resp_neg = self.client.get(
            self.url, {"scope": "all", "bucket": "active", "start": 0, "length": -1}
        )
        self.assertEqual(len(resp_neg.json()["data"]), 1)

        resp_zero = self.client.get(
            self.url, {"scope": "all", "bucket": "active", "start": 0, "length": 0}
        )
        self.assertEqual(len(resp_zero.json()["data"]), 1)

        # Create 105 extra orders to verify length=500 clamps to 100.
        extra_orders = [
            Order(
                user=self.users["buyer"],
                price=Decimal("100.00"),
                totalcost=Decimal("100.00"),
                deposit=Decimal("0.00"),
                paid=Decimal("0.00"),
                eve_type=self.types["rifter"],
                quantity=1,
                deliverysystem=self.systems["jita"],
                status=Order.OrderStatus.PENDING,
                cart_session_id=f"bulk-{i}",
            )
            for i in range(105)
        ]
        Order.objects.bulk_create(extra_orders)

        resp_big = self.client.get(
            self.url, {"scope": "all", "bucket": "active", "start": 0, "length": 500}
        )
        big_payload = resp_big.json()
        self.assertEqual(big_payload["recordsTotal"], 109)
        self.assertEqual(len(big_payload["data"]), 100)

        # Filtered vs total counts differ when filtering.
        resp_filtered = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "active",
                "search[value]": "Cerberus",
            },
        )
        filtered_payload = resp_filtered.json()
        self.assertEqual(filtered_payload["recordsTotal"], 109)
        self.assertEqual(filtered_payload["recordsFiltered"], 1)

    def test_sorting_columns_and_default_order(self):
        self.client.force_login(self.users["manager"])

        # Default sort is newest-first (-id).
        default_ids = [
            row["id"]
            for row in self.client.get(
                self.url, {"scope": "all", "bucket": "active"}
            ).json()["data"]
        ]
        self.assertEqual(default_ids, sorted(default_ids, reverse=True))

        sort_cases = [
            ("id", lambda r: r["id"]),
            ("quantity", lambda r: r["quantity"]),
            ("paid", lambda r: Decimal(r["paid"])),
            ("eve_type_name", lambda r: r["eve_type_name"]),
            ("delivery_system_name", lambda r: r["delivery_system_name"]),
        ]
        for col_name, key_fn in sort_cases:
            for direction, is_desc in (("asc", False), ("desc", True)):
                resp = self.client.get(
                    self.url,
                    {
                        "scope": "all",
                        "bucket": "active",
                        "columns[0][data]": col_name,
                        "order[0][column]": "0",
                        "order[0][dir]": direction,
                    },
                )
                self.assertEqual(resp.status_code, 200)
                values = [key_fn(row) for row in resp.json()["data"]]
                self.assertEqual(
                    values,
                    sorted(values, reverse=is_desc),
                    f"Sort failed for {col_name} {direction}",
                )

        # Compact multi-column sort (only sorted column data names sent, no full columns[] array)
        resp_multi = self.client.get(
            self.url,
            {
                "draw": "2",
                "start": "0",
                "length": "25",
                "scope": "all",
                "bucket": "active",
                "order[0][column]": "17",
                "order[0][dir]": "asc",
                "columns[17][data]": "delivery_system_name",
                "order[1][column]": "6",
                "order[1][dir]": "desc",
                "columns[6][data]": "quantity",
            },
        )
        self.assertEqual(resp_multi.status_code, 200)
        multi_rows = resp_multi.json()["data"]
        self.assertEqual(
            [(r["delivery_system_name"], -r["quantity"]) for r in multi_rows],
            sorted([(r["delivery_system_name"], -r["quantity"]) for r in multi_rows]),
        )

    def test_global_search(self):
        self.client.force_login(self.users["manager"])

        # Search by Order ID (use an explicit ID not present in dates/names)
        order_unique_id = Order.objects.create(
            id=98765,
            user=self.users["buyer"],
            price=Decimal("1000.00"),
            totalcost=Decimal("1000.00"),
            deposit=Decimal("0.00"),
            paid=Decimal("0.00"),
            eve_type=self.types["rifter"],
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.AWAITING_FINAL_PAYMENT,
            cart_session_id="sess-unique-id",
            estimated_delivery_date="",
        )
        resp_id = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "active",
                "search[value]": str(order_unique_id.id),
            },
        )
        self.assertEqual(
            [r["id"] for r in resp_id.json()["data"]],
            [order_unique_id.id],
        )

        # Search by item name
        resp_item = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "search[value]": "Cerberus"},
        )
        self.assertEqual(
            [r["id"] for r in resp_item.json()["data"]],
            [self.order_buyer_building.id],
        )

        # Search by delivery system
        resp_sys = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "search[value]": "Amarr"},
        )
        self.assertEqual(
            {r["id"] for r in resp_sys.json()["data"]},
            {self.order_buyer_building.id, self.order_other_active.id},
        )

        # Search by character name (scope=all)
        resp_char = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "search[value]": "Pilot Bravo"},
        )
        self.assertEqual(
            [r["id"] for r in resp_char.json()["data"]],
            [self.order_other_active.id],
        )

        # Search by notes (scope=all&bucket=active)
        resp_notes = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "search[value]": "secret note xyz"},
        )
        self.assertEqual(
            [r["id"] for r in resp_notes.json()["data"]],
            [self.order_other_active.id],
        )

        # Search by status label ("Pending" and "Building")
        resp_pending = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "search[value]": "Pending"},
        )
        self.assertEqual(
            [r["id"] for r in resp_pending.json()["data"]],
            [self.order_buyer_pending.id],
        )

        resp_building = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "search[value]": "Building"},
        )
        self.assertEqual(
            {r["id"] for r in resp_building.json()["data"]},
            {self.order_buyer_building.id, self.order_other_active.id},
        )

    def test_status_filter_parameter(self):
        self.client.force_login(self.users["manager"])

        resp = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "active",
                "status_filter": str(Order.OrderStatus.BUILDING_HULL),
            },
        )
        payload = resp.json()
        self.assertEqual(payload["recordsFiltered"], 1)
        self.assertEqual(
            [r["id"] for r in payload["data"]],
            [self.order_buyer_building.id],
        )

        # Blank status_filter is ignored.
        resp_blank = self.client.get(
            self.url,
            {"scope": "all", "bucket": "active", "status_filter": "   "},
        )
        self.assertEqual(resp_blank.json()["recordsFiltered"], 4)

    def test_fallback_to_username_without_main_character(self):
        self.client.force_login(self.users["manager"])
        resp = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "active",
                "search[value]": "no_main_char_user",
            },
        )
        rows = resp.json()["data"]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]["id"], self.order_no_char.id)
        self.assertEqual(rows[0]["character_name"], "no_main_char_user")

    def test_urls_included_only_on_scope_all(self):
        self.client.force_login(self.users["manager"])
        expected_url_keys = {"update"}

        for bucket in ("active", "completed", "all"):
            rows = self.client.get(self.url, {"scope": "all", "bucket": bucket}).json()[
                "data"
            ]
            self.assertTrue(len(rows) > 0)
            for row in rows:
                self.assertIn("urls", row)
                self.assertEqual(set(row["urls"].keys()), expected_url_keys)

        self.client.force_login(self.users["buyer"])
        mine_active = self.client.get(
            self.url, {"scope": "mine", "bucket": "active"}
        ).json()["data"]
        self.assertTrue(len(mine_active) > 0)
        for row in mine_active:
            self.assertNotIn("urls", row)

    def test_spreadsheet_fields_filters_sorting_and_summary(self):
        self.client.force_login(self.users["manager"])

        # Set explicit dates and deposit_taken on test orders
        Order.objects.filter(pk=self.order_buyer_pending.pk).update(
            created_at=datetime(2026, 5, 1, 12, 0, tzinfo=dt_timezone.utc),
            deposit_taken_from_master=True,
        )
        Order.objects.filter(pk=self.order_buyer_delivered.pk).update(
            created_at=datetime(2026, 4, 1, 12, 0, tzinfo=dt_timezone.utc),
            delivered_at=date(2026, 4, 15),
            deposit_taken_from_master=True,
        )

        # Bucket "all" includes active + completed; summary excludes REJECTED
        all_resp = self.client.get(self.url, {"scope": "all", "bucket": "all"})
        self.assertEqual(all_resp.status_code, 200)
        payload = all_resp.json()
        self.assertEqual(payload["recordsTotal"], 6)
        self.assertIn("summary", payload)
        summary = payload["summary"]
        # 5 non-rejected orders (order_other_rejected excluded)
        self.assertEqual(summary["order_count"], 5)
        self.assertEqual(summary["total_units"], 2 + 1 + 5 + 3 + 4)
        self.assertEqual(
            Decimal(summary["total_value"]),
            Decimal("20000000.00")
            + Decimal("200000000.00")
            + Decimal("2500000.00")
            + Decimal("45000000.00")
            + Decimal("4000000.00"),
        )
        self.assertEqual(
            Decimal(summary["total_paid"]),
            Decimal("1000000.00")
            + Decimal("50000000.00")
            + Decimal("2500000.00")
            + Decimal("5000000.00"),
        )

        rows_by_id = {r["id"]: r for r in payload["data"]}
        delivered_row = rows_by_id[self.order_buyer_delivered.id]
        self.assertEqual(delivered_row["group_name"], "Frigate")
        self.assertEqual(delivered_row["created_at"], "2026-04-01")
        self.assertEqual(delivered_row["delivered_at"], "2026-04-15")
        self.assertEqual(delivered_row["time_to_complete"], 14)
        self.assertEqual(Decimal(delivered_row["remaining"]), Decimal("0.00"))
        self.assertEqual(delivered_row["notes"], "Done deal")

        rejected_row = rows_by_id[self.order_other_rejected.id]
        self.assertEqual(Decimal(rejected_row["effective_total"]), Decimal("0.00"))
        self.assertEqual(Decimal(rejected_row["remaining"]), Decimal("0.00"))

        # Group filter (ship group via g:<id>)
        cruiser_group_id = self.types["caracal"].group_id
        resp_group = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "all",
                "group_filter": f"g:{cruiser_group_id}",
            },
        )
        self.assertEqual(
            {r["id"] for r in resp_group.json()["data"]},
            {
                self.order_buyer_pending.id,
                self.order_buyer_building.id,
                self.order_other_active.id,
            },
        )

        # Non-ship items roll up to their EVE SDE ItemCategory (e.g. Module)
        cat_module = ItemCategory.objects.create(id=7, name="Module")
        group_rep = ItemGroup.objects.create(
            id=62, name="Capital Armor Repairer", category=cat_module, published=1
        )
        type_rep = ItemType.objects.create(
            id=41492,
            name="CONCORD Capital Armor Repairer",
            group=group_rep,
            published=1,
            meta_group_id_raw=4,
        )
        mod_order = Order.objects.create(
            user=self.users["buyer"],
            price=Decimal("550000000.00"),
            totalcost=Decimal("550000000.00"),
            deposit=Decimal("55000000.00"),
            paid=Decimal("55000000.00"),
            eve_type=type_rep,
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.DEPOSIT_RECIEVED,
            cart_session_id="sess-mod-1",
        )
        resp_mod = self.client.get(
            self.url,
            {"scope": "all", "bucket": "all", "group_filter": "c:7"},
        )
        mod_rows = resp_mod.json()["data"]
        self.assertEqual([r["id"] for r in mod_rows], [mod_order.id])
        self.assertEqual(mod_rows[0]["group_name"], "Module")
        mod_order.delete()

        # Deposit taken from master filter
        resp_taken = self.client.get(
            self.url,
            {"scope": "all", "bucket": "all", "deposit_master_filter": "yes"},
        )
        self.assertEqual(
            {r["id"] for r in resp_taken.json()["data"]},
            {self.order_buyer_pending.id, self.order_buyer_delivered.id},
        )

        # Delivery date range filter
        resp_deliv = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "all",
                "delivery_date_from": "2026-04-01",
                "delivery_date_to": "2026-04-30",
            },
        )
        self.assertEqual(
            [r["id"] for r in resp_deliv.json()["data"]],
            [self.order_buyer_delivered.id],
        )

        # Search matches real EVE group name & completed notes
        resp_search_group = self.client.get(
            self.url,
            {"scope": "all", "bucket": "all", "search[value]": "Frigate"},
        )
        self.assertEqual(
            {r["id"] for r in resp_search_group.json()["data"]},
            {
                self.order_buyer_delivered.id,
                self.order_other_rejected.id,
                self.order_no_char.id,
            },
        )

        resp_search_completed_note = self.client.get(
            self.url,
            {"scope": "all", "bucket": "completed", "search[value]": "Done deal"},
        )
        self.assertEqual(
            [r["id"] for r in resp_search_completed_note.json()["data"]],
            [self.order_buyer_delivered.id],
        )

        # Sort on computed columns (remaining, subtotal, effective_total)
        for col in ("remaining", "subtotal", "effective_total"):
            resp_sort = self.client.get(
                self.url,
                {
                    "scope": "all",
                    "bucket": "all",
                    "columns[0][data]": col,
                    "order[0][column]": "0",
                    "order[0][dir]": "desc",
                },
            )
            self.assertEqual(resp_sort.status_code, 200)
            vals = [Decimal(r[col]) for r in resp_sort.json()["data"]]
            self.assertEqual(vals, sorted(vals, reverse=True))

    def test_multi_select_or_filters(self):
        self.client.force_login(self.users["manager"])

        # Multi-select status OR filter (Pending OR Building Parts)
        resp_statuses = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "all",
                "status_filter": (
                    f"{Order.OrderStatus.PENDING},{Order.OrderStatus.BUILDING_PARTS}"
                ),
            },
        )
        self.assertEqual(resp_statuses.status_code, 200)
        self.assertEqual(
            {r["id"] for r in resp_statuses.json()["data"]},
            {self.order_buyer_pending.id, self.order_other_active.id},
        )

        # Multi-select group OR filter mixing a ship group (g:) and non-ship category (c:)
        cat_module, _ = ItemCategory.objects.get_or_create(
            id=7, defaults={"name": "Module"}
        )
        group_rep, _ = ItemGroup.objects.get_or_create(
            id=62,
            defaults={
                "name": "Capital Armor Repairer",
                "category": cat_module,
                "published": 1,
            },
        )
        type_rep, _ = ItemType.objects.get_or_create(
            id=41492,
            defaults={
                "name": "CONCORD Capital Armor Repairer",
                "group": group_rep,
                "published": 1,
                "meta_group_id_raw": 4,
            },
        )
        mod_order = Order.objects.create(
            user=self.users["buyer"],
            price=Decimal("550000000.00"),
            totalcost=Decimal("550000000.00"),
            deposit=Decimal("55000000.00"),
            paid=Decimal("55000000.00"),
            eve_type=type_rep,
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.DEPOSIT_RECIEVED,
            cart_session_id="sess-mod-or-1",
        )
        try:
            cruiser_gid = self.types["caracal"].group_id
            resp_groups = self.client.get(
                self.url,
                {
                    "scope": "all",
                    "bucket": "all",
                    "group_filter": f"g:{cruiser_gid},c:7",
                },
            )
            self.assertEqual(resp_groups.status_code, 200)
            self.assertEqual(
                {r["id"] for r in resp_groups.json()["data"]},
                {
                    self.order_buyer_pending.id,
                    self.order_buyer_building.id,
                    self.order_other_active.id,
                    mod_order.id,
                },
            )
        finally:
            mod_order.delete()

        # Deposit master filter with both yes and no selected behaves as unfiltered (All)
        Order.objects.filter(pk=self.order_buyer_pending.pk).update(
            deposit_taken_from_master=True
        )
        resp_both_master = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "all",
                "deposit_master_filter": "yes,no",
            },
        )
        self.assertEqual(resp_both_master.status_code, 200)
        self.assertEqual(
            resp_both_master.json()["recordsFiltered"],
            resp_both_master.json()["recordsTotal"],
        )

    def test_constant_query_count_no_n_plus_1(self):
        self.client.force_login(self.users["manager"])

        # Measure query count with 2 active orders.
        Order.objects.filter(status__lt=Order.OrderStatus.DELIVERED).delete()
        for i in range(2):
            Order.objects.create(
                user=self.users["buyer"],
                price=Decimal("1000.00"),
                totalcost=Decimal("1000.00"),
                deposit=Decimal("0.00"),
                paid=Decimal("0.00"),
                eve_type=self.types["cerberus"],
                quantity=1,
                deliverysystem=self.systems["jita"],
                status=Order.OrderStatus.PENDING,
                cart_session_id=f"n1-small-{i}",
            )

        with CaptureQueriesContext(connection) as ctx_small:
            resp_small = self.client.get(
                self.url, {"scope": "all", "bucket": "active", "length": 25}
            )
        self.assertEqual(resp_small.status_code, 200)
        self.assertEqual(len(resp_small.json()["data"]), 2)

        # Add 13 more orders (15 total) and confirm query count does NOT grow.
        for i in range(13):
            Order.objects.create(
                user=self.users["other_buyer"],
                price=Decimal("2000.00"),
                totalcost=Decimal("2000.00"),
                deposit=Decimal("0.00"),
                paid=Decimal("0.00"),
                eve_type=self.types["caracal"],
                quantity=1,
                deliverysystem=self.systems["amarr"],
                status=Order.OrderStatus.BUILDING_PARTS,
                cart_session_id=f"n1-large-{i}",
            )

        with CaptureQueriesContext(connection) as ctx_large:
            resp_large = self.client.get(
                self.url, {"scope": "all", "bucket": "active", "length": 25}
            )
        self.assertEqual(resp_large.status_code, 200)
        self.assertEqual(len(resp_large.json()["data"]), 15)
        self.assertEqual(len(ctx_small), len(ctx_large))
        order_queries_small = [
            q for q in ctx_small.captured_queries if "georgeforge_order" in q["sql"]
        ]
        order_queries_large = [
            q for q in ctx_large.captured_queries if "georgeforge_order" in q["sql"]
        ]
        self.assertEqual(len(order_queries_small), 2)
        self.assertEqual(len(order_queries_large), 2)

    def test_orders_export_csv_permissions_filters_sorting_and_safety(self):
        export_url = reverse("georgeforge:orders_export_csv")

        # Unauthenticated and non-manager users are redirected away
        self.assertEqual(self.client.get(export_url).status_code, 302)
        self.client.force_login(self.users["buyer"])
        self.assertEqual(self.client.get(export_url).status_code, 302)

        self.client.force_login(self.users["manager"])

        # Set formula-like note & explicit dates/flags to verify safety and columns
        Order.objects.filter(pk=self.order_buyer_pending.pk).update(
            notes="=SUM(A1:A2)",
            deposit_taken_from_master=True,
            created_at=datetime(2026, 5, 1, 12, 0, tzinfo=dt_timezone.utc),
        )
        Order.objects.filter(pk=self.order_buyer_delivered.pk).update(
            created_at=datetime(2026, 4, 1, 12, 0, tzinfo=dt_timezone.utc),
            delivered_at=date(2026, 4, 15),
        )

        # Export all orders
        resp_all = self.client.get(export_url, {"bucket": "all"})
        self.assertEqual(resp_all.status_code, 200)
        self.assertTrue(resp_all["Content-Type"].startswith("text/csv"))
        self.assertIn(
            'attachment; filename="georgeforge-orders-all-',
            resp_all["Content-Disposition"],
        )
        csv_text = b"".join(resp_all.streaming_content).decode("utf-8")
        rows = list(csv.reader(io.StringIO(csv_text)))
        self.assertEqual(
            rows[0],
            [
                "#",
                "Order Date",
                "Pilot",
                "Item",
                "Group",
                "Qty",
                "Price / Hull",
                "Sub Total",
                "Total",
                "Deposit",
                "Deposit Taken from Master Wallet",
                "Remaining",
                "Status",
                "ETA",
                "Delivery Date",
                "Time to Complete (Days)",
                "System",
                "Notes",
            ],
        )
        # Header + all 6 seeded orders
        self.assertEqual(len(rows), 7)
        by_id = {int(r[0]): r for r in rows[1:]}

        # Pending order: formula neutralized in Notes, numeric fields untouched, Yes for Master Wallet
        pending_row = by_id[self.order_buyer_pending.id]
        self.assertEqual(pending_row[1], "2026-05-01")
        self.assertEqual(pending_row[10], "Yes")
        self.assertEqual(pending_row[17], "'=SUM(A1:A2)")

        # Delivered order: time_to_complete = 14 days
        delivered_row = by_id[self.order_buyer_delivered.id]
        self.assertEqual(delivered_row[14], "2026-04-15")
        self.assertEqual(delivered_row[15], "14")

        # Rejected order: effective total & remaining are 0.00
        rejected_row = by_id[self.order_other_rejected.id]
        self.assertEqual(rejected_row[8], "0.00")
        self.assertEqual(rejected_row[11], "0.00")

        # Filtered + sorted export (multi-status OR + sort by quantity asc)
        resp_filtered = self.client.get(
            export_url,
            {
                "bucket": "active",
                "status_filter": (
                    f"{Order.OrderStatus.PENDING},{Order.OrderStatus.BUILDING_PARTS}"
                ),
                "columns[6][data]": "quantity",
                "order[0][column]": "6",
                "order[0][dir]": "asc",
            },
        )
        self.assertEqual(resp_filtered.status_code, 200)
        filtered_rows = list(
            csv.reader(
                io.StringIO(b"".join(resp_filtered.streaming_content).decode("utf-8"))
            )
        )
        # Pending (qty=2) then Building Parts (qty=3)
        self.assertEqual(
            [int(r[0]) for r in filtered_rows[1:]],
            [self.order_buyer_pending.id, self.order_other_active.id],
        )

        # Invalid bucket -> 400
        self.assertEqual(
            self.client.get(export_url, {"bucket": "bogus"}).status_code, 400
        )

    def test_build_id_range_filter_api_and_export(self):
        self.client.force_login(self.users["manager"])
        export_url = reverse("georgeforge:orders_export_csv")

        all_ids = sorted(
            [
                self.order_buyer_pending.id,
                self.order_buyer_building.id,
                self.order_buyer_delivered.id,
                self.order_other_active.id,
                self.order_other_rejected.id,
                self.order_no_char.id,
            ]
        )
        # Inclusive lower bound (build_id_min)
        resp_min = self.client.get(
            self.url,
            {"scope": "all", "bucket": "all", "build_id_min": str(all_ids[3])},
        )
        self.assertEqual(resp_min.status_code, 200)
        payload_min = resp_min.json()
        self.assertEqual(payload_min["recordsTotal"], 6)
        self.assertEqual(payload_min["recordsFiltered"], 3)
        self.assertEqual(
            sorted(r["id"] for r in payload_min["data"]),
            all_ids[3:],
        )

        # Inclusive upper bound (build_id_max)
        resp_max = self.client.get(
            self.url,
            {"scope": "all", "bucket": "all", "build_id_max": str(all_ids[2])},
        )
        self.assertEqual(resp_max.status_code, 200)
        payload_max = resp_max.json()
        self.assertEqual(payload_max["recordsFiltered"], 3)
        self.assertEqual(
            sorted(r["id"] for r in payload_max["data"]),
            all_ids[:3],
        )

        # Both bounds (inclusive range) + KPI summary updates accordingly
        resp_range = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "all",
                "build_id_min": str(all_ids[1]),
                "build_id_max": str(all_ids[3]),
            },
        )
        self.assertEqual(resp_range.status_code, 200)
        payload_range = resp_range.json()
        self.assertEqual(payload_range["recordsFiltered"], 3)
        self.assertEqual(
            sorted(r["id"] for r in payload_range["data"]),
            all_ids[1:4],
        )
        self.assertEqual(payload_range["summary"]["order_count"], 3)

        # Single ID (min == max)
        resp_exact = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "all",
                "build_id_min": str(self.order_buyer_building.id),
                "build_id_max": str(self.order_buyer_building.id),
            },
        )
        self.assertEqual(
            [r["id"] for r in resp_exact.json()["data"]],
            [self.order_buyer_building.id],
        )

        # Inverted range (min > max) and max=0 return 0 rows cleanly
        resp_inverted = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "all",
                "build_id_min": str(all_ids[4]),
                "build_id_max": str(all_ids[1]),
            },
        )
        self.assertEqual(resp_inverted.status_code, 200)
        self.assertEqual(resp_inverted.json()["recordsFiltered"], 0)
        self.assertEqual(resp_inverted.json()["data"], [])

        resp_zero_max = self.client.get(
            self.url,
            {"scope": "all", "bucket": "all", "build_id_max": "0"},
        )
        self.assertEqual(resp_zero_max.status_code, 200)
        self.assertEqual(resp_zero_max.json()["recordsFiltered"], 0)

        # Malformed or negative bounds are ignored silently
        resp_malformed = self.client.get(
            self.url,
            {
                "scope": "all",
                "bucket": "all",
                "build_id_min": "abc",
                "build_id_max": "-5",
            },
        )
        self.assertEqual(resp_malformed.status_code, 200)
        self.assertEqual(resp_malformed.json()["recordsFiltered"], 6)

        # CSV export respects build_id_min and build_id_max
        resp_csv = self.client.get(
            export_url,
            {
                "bucket": "all",
                "build_id_min": str(all_ids[2]),
                "build_id_max": str(all_ids[4]),
                "columns[1][data]": "id",
                "order[0][column]": "1",
                "order[0][dir]": "asc",
            },
        )
        self.assertEqual(resp_csv.status_code, 200)
        csv_rows = list(
            csv.reader(
                io.StringIO(b"".join(resp_csv.streaming_content).decode("utf-8"))
            )
        )
        self.assertEqual([int(r[0]) for r in csv_rows[1:]], all_ids[2:5])

        # scope="mine" ignores manager-only build_id filters
        self.client.force_login(self.users["buyer"])
        resp_mine = self.client.get(
            self.url,
            {
                "scope": "mine",
                "bucket": "active",
                "build_id_max": "0",
            },
        )
        self.assertEqual(resp_mine.status_code, 200)
        self.assertEqual(resp_mine.json()["recordsFiltered"], 2)


class EveTypeIconTests(TestCase):
    """Tests for evetype_icon template filter and helper functions."""

    @classmethod
    def setUpTestData(cls):
        cls.t1 = ItemType.objects.create(
            id=621, name="Caracal", published=1, meta_group_id_raw=1
        )
        cls.t2 = ItemType.objects.create(
            id=11993, name="Cerberus", published=1, meta_group_id_raw=2
        )
        cls.no_meta = ItemType.objects.create(
            id=587, name="Rifter", published=1, meta_group_id_raw=None
        )

    def test_evetype_icon_zero_queries(self):
        loaded = ItemType.objects.get(pk=self.t2.pk)
        with self.assertNumQueries(0):
            html = evetype_icon(loaded, size=32)
        self.assertIn(evetype_icon_url(self.t2.id), html)
        self.assertIn('class="pip"', html)

    def test_evetype_icon_pip_rendering(self):
        self.assertIsNone(evetype_pip_url(None))
        self.assertIsNone(evetype_pip_url(1))
        pip_t2 = evetype_pip_url(2)
        self.assertIsNotNone(pip_t2)
        self.assertIn("georgeforge/img/2.png", pip_t2)

        html_t2 = evetype_icon(self.t2)
        self.assertIn(f'src="{pip_t2}"', html_t2)

        html_t1 = evetype_icon(self.t1)
        self.assertNotIn('class="pip"', html_t1)

        html_none = evetype_icon(self.no_meta)
        self.assertNotIn('class="pip"', html_none)


class OrderUpdateEndpointsTests(TestCase):
    """Tests for AJAX order inline update endpoints."""

    @classmethod
    def setUpTestData(cls):
        fixtures = _create_base_fixtures()
        cls.types = fixtures["types"]
        cls.systems = fixtures["systems"]
        cls.delivery_systems = fixtures["delivery_systems"]
        cls.users = fixtures["users"]

    def setUp(self):
        self.client.force_login(self.users["manager"])
        self.order = Order.objects.create(
            user=self.users["buyer"],
            price=Decimal("10000.00"),
            totalcost=Decimal("20000.00"),
            deposit=Decimal("5000.00"),
            paid=Decimal("0.00"),
            eve_type=self.types["caracal"],
            quantity=2,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.AWAITING_DEPOSIT,
            cart_session_id="cascade-session-1",
            estimated_delivery_date="",
        )

    def _patch_order(self, order_id, payload):
        url = reverse("georgeforge:order_update", args=[order_id])
        return self.client.patch(
            url,
            data=json.dumps(payload),
            content_type="application/json",
        )

    def test_order_update_paid(self):
        resp = self._patch_order(self.order.id, {"paid": "1,234.50"})
        self.assertEqual(resp.status_code, 200)
        payload = resp.json()
        self.assertTrue(payload["success"])
        self.assertEqual(payload["order"]["paid"], "1234.50")
        self.assertEqual(payload["order"]["totalcost"], "20000.00")
        self.assertEqual(payload["order"]["deposit"], "5000.00")
        self.order.refresh_from_db()
        self.assertEqual(self.order.paid, Decimal("1234.50"))

        # Reject negative, invalid, and oversized (> max_digits) values with 400.
        for bad_value in ("-10.00", "not-a-number", "NaN", "", "9" * 26):
            bad_resp = self._patch_order(self.order.id, {"paid": bad_value})
            self.assertEqual(
                bad_resp.status_code, 400, f"Expected 400 for {bad_value!r}"
            )

        # Reject empty patch payload
        self.assertEqual(self._patch_order(self.order.id, {}).status_code, 400)

    def test_order_update_system(self):
        # Valid enabled delivery system
        resp = self._patch_order(
            self.order.id, {"deliverysystem_id": self.systems["amarr"].id}
        )
        self.assertEqual(resp.status_code, 200)
        payload = resp.json()
        self.assertTrue(payload["success"])
        self.assertEqual(payload["order"]["delivery_system_name"], "Amarr")
        self.order.refresh_from_db()
        self.assertEqual(self.order.deliverysystem_id, self.systems["amarr"].id)

        # Disabled delivery system -> 400
        resp_disabled = self._patch_order(
            self.order.id, {"deliverysystem_id": self.systems["dodixie"].id}
        )
        self.assertEqual(resp_disabled.status_code, 400)

        # Unknown system ID -> 400
        resp_unknown = self._patch_order(self.order.id, {"deliverysystem_id": 99999999})
        self.assertEqual(resp_unknown.status_code, 400)

    @patch("georgeforge.views.Order.cancel_invoice")
    @patch("georgeforge.views.send_order_invoice")
    @patch("georgeforge.views.send_statusupdate_dm")
    def test_order_update_status_and_deposit_cascade(
        self, mock_dm, mock_invoice, mock_cancel_invoice
    ):
        linked_awaiting = Order.objects.create(
            user=self.users["buyer"],
            price=Decimal("5000.00"),
            totalcost=Decimal("5000.00"),
            deposit=Decimal("1000.00"),
            paid=Decimal("0.00"),
            eve_type=self.types["rifter"],
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.AWAITING_DEPOSIT,
            cart_session_id="cascade-session-1",
        )
        linked_pending = Order.objects.create(
            user=self.users["buyer"],
            price=Decimal("5000.00"),
            totalcost=Decimal("5000.00"),
            deposit=Decimal("1000.00"),
            paid=Decimal("0.00"),
            eve_type=self.types["cerberus"],
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.PENDING,
            cart_session_id="cascade-session-1",
        )
        other_session_awaiting = Order.objects.create(
            user=self.users["buyer"],
            price=Decimal("5000.00"),
            totalcost=Decimal("5000.00"),
            deposit=Decimal("1000.00"),
            paid=Decimal("0.00"),
            eve_type=self.types["rifter"],
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.AWAITING_DEPOSIT,
            cart_session_id="different-session",
        )

        resp = self._patch_order(
            self.order.id, {"status": int(Order.OrderStatus.DEPOSIT_RECIEVED)}
        )
        self.assertEqual(resp.status_code, 200)
        payload = resp.json()
        self.assertTrue(payload["success"])
        updated_pks = {entry["pk"] for entry in payload["updatedOrders"]}
        self.assertEqual(updated_pks, {self.order.pk, linked_awaiting.pk})

        self.order.refresh_from_db()
        linked_awaiting.refresh_from_db()
        linked_pending.refresh_from_db()
        other_session_awaiting.refresh_from_db()

        self.assertEqual(self.order.status, Order.OrderStatus.DEPOSIT_RECIEVED)
        self.assertEqual(linked_awaiting.status, Order.OrderStatus.DEPOSIT_RECIEVED)
        self.assertEqual(linked_pending.status, Order.OrderStatus.PENDING)
        self.assertEqual(
            other_session_awaiting.status, Order.OrderStatus.AWAITING_DEPOSIT
        )
        mock_cancel_invoice.assert_called_once_with(self.order)
        self.assertEqual(mock_dm.call_count, 2)
        mock_invoice.assert_not_called()

    @patch("georgeforge.views.send_deliverydateupdate_dm")
    def test_order_update_estimated_date(self, mock_eta_dm):
        resp_set = self._patch_order(
            self.order.id, {"estimated_delivery_date": " 2026-07-04 "}
        )
        self.assertEqual(resp_set.status_code, 200)
        self.assertEqual(
            resp_set.json()["order"]["estimated_delivery_date"], "2026-07-04"
        )
        self.order.refresh_from_db()
        self.assertEqual(self.order.estimated_delivery_date, "2026-07-04")
        self.assertEqual(mock_eta_dm.call_count, 1)

        resp_clear = self._patch_order(
            self.order.id, {"estimated_delivery_date": "   "}
        )
        self.assertEqual(resp_clear.status_code, 200)
        self.assertEqual(resp_clear.json()["order"]["estimated_delivery_date"], "")
        self.order.refresh_from_db()
        self.assertEqual(self.order.estimated_delivery_date, "")
        self.assertEqual(mock_eta_dm.call_count, 2)

        # Reject ETA longer than model max_length=50
        resp_too_long = self._patch_order(
            self.order.id, {"estimated_delivery_date": "x" * 51}
        )
        self.assertEqual(resp_too_long.status_code, 400)

    @patch("georgeforge.views.send_statusupdate_dm")
    def test_status_delivered_auto_sets_delivery_date(self, _mock_dm):
        resp = self._patch_order(
            self.order.id, {"status": int(Order.OrderStatus.DELIVERED)}
        )
        self.assertEqual(resp.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.delivered_at, timezone.localdate())
        self.assertEqual(
            resp.json()["order"]["delivered_at"], timezone.localdate().isoformat()
        )

    def test_order_update_price_and_quantity_with_discount(self):
        self.order.discount_amount = Decimal("2000.00")
        self.order.original_price = Decimal("20000.00")
        self.order.totalcost = Decimal("18000.00")
        self.order.save()

        resp = self._patch_order(self.order.id, {"price": "15,000"})
        self.assertEqual(resp.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.price, Decimal("15000.00"))
        self.assertEqual(self.order.subtotal, Decimal("30000.00"))
        self.assertEqual(self.order.totalcost, Decimal("28000.00"))

        # Allow 0 price (e.g. Corp Spare Stock)
        resp_zero = self._patch_order(self.order.id, {"price": "0"})
        self.assertEqual(resp_zero.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.totalcost, Decimal("0.00"))
        self.assertEqual(self.order.deposit, Decimal("0.00"))

        # Reject negative and oversized (> max_digits=15) price
        self.assertEqual(
            self._patch_order(self.order.id, {"price": "-1"}).status_code, 400
        )
        self.assertEqual(
            self._patch_order(self.order.id, {"price": "9" * 16}).status_code, 400
        )

        # Quantity update recalculates totals
        self.order.price = Decimal("10000.00")
        self.order.discount_amount = Decimal("0.00")
        self.order.original_price = None
        self.order.save()
        resp_qty = self._patch_order(self.order.id, {"quantity": 3})
        self.assertEqual(resp_qty.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.quantity, 3)
        self.assertEqual(self.order.totalcost, Decimal("30000.00"))

    def test_order_update_dates_deposit_taken_and_notes(self):
        # Order date
        self.assertEqual(
            self._patch_order(self.order.id, {"created_at": "2026-05-01"}).status_code,
            200,
        )
        self.assertEqual(
            self._patch_order(self.order.id, {"created_at": "not-a-date"}).status_code,
            400,
        )

        # Delivery date
        resp_d = self._patch_order(self.order.id, {"delivered_at": "2026-05-11"})
        self.assertEqual(resp_d.status_code, 200)
        self.assertEqual(resp_d.json()["order"]["time_to_complete"], 10)
        self.assertEqual(
            self._patch_order(self.order.id, {"delivered_at": ""}).status_code, 200
        )
        self.order.refresh_from_db()
        self.assertIsNone(self.order.delivered_at)

        # Deposit taken from Master
        self.assertEqual(
            self._patch_order(
                self.order.id, {"deposit_taken_from_master": True}
            ).status_code,
            200,
        )
        self.order.refresh_from_db()
        self.assertTrue(self.order.deposit_taken_from_master)
        self.assertEqual(
            self._patch_order(
                self.order.id, {"deposit_taken_from_master": "maybe"}
            ).status_code,
            400,
        )

        # Notes
        resp_n = self._patch_order(
            self.order.id, {"notes": "Contract 235815387 Sold to Pilot Alpha"}
        )
        self.assertEqual(resp_n.status_code, 200)
        self.order.refresh_from_db()
        self.assertEqual(self.order.notes, "Contract 235815387 Sold to Pilot Alpha")

    @patch("georgeforge.views.send_statusupdate_dm")
    def test_bulk_update_endpoint(self, _mock_dm):
        other = Order.objects.create(
            user=self.users["other_buyer"],
            price=Decimal("5000.00"),
            totalcost=Decimal("5000.00"),
            deposit=Decimal("0.00"),
            paid=Decimal("0.00"),
            eve_type=self.types["rifter"],
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.PENDING,
            cart_session_id="bulk-test-2",
        )
        url = reverse("georgeforge:order_bulk_update")

        resp_taken = self.client.post(
            url,
            data=json.dumps(
                {
                    "order_ids": [self.order.id, other.id],
                    "field": "deposit_taken_from_master",
                    "value": True,
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(resp_taken.status_code, 200)
        self.assertEqual(resp_taken.json()["updated"], 2)
        self.order.refresh_from_db()
        other.refresh_from_db()
        self.assertTrue(self.order.deposit_taken_from_master)
        self.assertTrue(other.deposit_taken_from_master)

        resp_status = self.client.post(
            url,
            data=json.dumps(
                {
                    "order_ids": [self.order.id, other.id],
                    "field": "status",
                    "value": Order.OrderStatus.DELIVERED,
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(resp_status.status_code, 200)
        self.order.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(self.order.status, Order.OrderStatus.DELIVERED)
        self.assertEqual(self.order.delivered_at, timezone.localdate())
        self.assertEqual(other.delivered_at, timezone.localdate())

        # Invalid field returns 400
        self.assertEqual(
            self.client.post(
                url,
                data=json.dumps(
                    {"order_ids": [self.order.id], "field": "bad", "value": "x"}
                ),
                content_type="application/json",
            ).status_code,
            400,
        )

    @patch("georgeforge.tasks.Order.generate_invoice")
    @patch("georgeforge.views.Order.cancel_invoice")
    @patch("georgeforge.views.send_statusupdate_dm")
    def test_bulk_reject_same_cart_session_skips_intermediate_invoice(
        self, mock_dm, mock_cancel_invoice, mock_generate_invoice
    ):
        sibling = Order.objects.create(
            user=self.users["buyer"],
            price=Decimal("8000.00"),
            totalcost=Decimal("8000.00"),
            deposit=Decimal("2000.00"),
            paid=Decimal("0.00"),
            eve_type=self.types["rifter"],
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.AWAITING_DEPOSIT,
            cart_session_id=self.order.cart_session_id,
        )
        url = reverse("georgeforge:order_bulk_update")
        resp = self.client.post(
            url,
            data=json.dumps(
                {
                    "order_ids": [self.order.id, sibling.id],
                    "field": "status",
                    "value": Order.OrderStatus.REJECTED,
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json()["updated"], 2)
        self.order.refresh_from_db()
        sibling.refresh_from_db()
        self.assertEqual(self.order.status, Order.OrderStatus.REJECTED)
        self.assertEqual(sibling.status, Order.OrderStatus.REJECTED)
        # Deduplicated per cart_session_id and evaluated after both rows are saved
        self.assertEqual(mock_cancel_invoice.call_count, 1)
        mock_generate_invoice.assert_not_called()
        self.assertEqual(mock_dm.call_count, 2)

    def test_send_order_invoice_skips_user_without_main_character(self):
        # George Forge
        from georgeforge.tasks import send_order_invoice

        no_main_user = AuthUtils.create_user("no_main_pilot")
        order = Order.objects.create(
            user=no_main_user,
            price=Decimal("10000.00"),
            totalcost=Decimal("10000.00"),
            deposit=Decimal("2500.00"),
            paid=Decimal("0.00"),
            eve_type=self.types["caracal"],
            quantity=1,
            deliverysystem=self.systems["jita"],
            status=Order.OrderStatus.AWAITING_DEPOSIT,
            cart_session_id="no-main-session",
        )
        self.assertEqual(send_order_invoice(order), 0)

    def test_lookup_and_manual_order_create(self):
        ForSale.objects.create(
            eve_type=self.types["cerberus"],
            description="Store cruiser",
            price=Decimal("250000000.00"),
            deposit=Decimal("25000000.00"),
        )
        unpublished_type = ItemType.objects.create(
            id=999001,
            name="Cerberus Test Unpublished",
            group=self.types["cerberus"].group,
            published=0,
        )
        ForSale.objects.create(
            eve_type=unpublished_type,
            description="Should never show in lookup",
            price=Decimal("1.00"),
            deposit=Decimal("0.00"),
        )

        # Item lookup returns published store item with default price and skips unpublished
        resp_items = self.client.get(
            reverse("georgeforge:order_lookup_items"), {"q": "Cerb"}
        )
        self.assertEqual(resp_items.status_code, 200)
        items = resp_items.json()["results"]
        self.assertEqual(len(items), 1)
        self.assertTrue(items[0]["in_store"])
        self.assertEqual(items[0]["default_price"], "250000000.00")

        # Pilot lookup finds buyer by main character name
        resp_users = self.client.get(
            reverse("georgeforge:order_lookup_users"), {"q": "Alpha"}
        )
        self.assertEqual(resp_users.status_code, 200)
        users = resp_users.json()["results"]
        self.assertEqual(len(users), 1)
        self.assertEqual(users[0]["id"], self.users["buyer"].id)

        # Manual order creation
        create_url = reverse("georgeforge:order_create")
        resp_create = self.client.post(
            create_url,
            data=json.dumps(
                {
                    "user_id": self.users["buyer"].id,
                    "eve_type_id": self.types["cerberus"].id,
                    "quantity": 2,
                    "price": "250000000",
                    "paid": "50000000",
                    "deliverysystem_id": self.systems["jita"].id,
                    "status": Order.OrderStatus.DELIVERED,
                    "deposit_taken_from_master": True,
                    "notes": "Manual contract test",
                }
            ),
            content_type="application/json",
        )
        self.assertEqual(resp_create.status_code, 201)
        created = resp_create.json()["order"]
        self.assertEqual(created["group_name"], "Cruiser")
        self.assertEqual(Decimal(created["totalcost"]), Decimal("500000000.00"))
        self.assertEqual(Decimal(created["remaining"]), Decimal("450000000.00"))
        self.assertEqual(created["delivered_at"], timezone.localdate().isoformat())
        self.assertTrue(created["deposit_taken_from_master"])

        # Corp Spare Stock (on_behalf) creation uses configured manager character
        CharacterOwnership.objects.get_or_create(
            character=self.users["manager"].profile.main_character,
            defaults={"user": self.users["manager"], "owner_hash": "mgr-hash-1003"},
        )
        with patch(
            "georgeforge.views.app_settings.GEORGEFORGE_MANAGER_ORDER_CHARACTER_ID",
            1003,
        ):
            resp_corp = self.client.post(
                create_url,
                data=json.dumps(
                    {
                        "on_behalf": True,
                        "eve_type_id": self.types["rifter"].id,
                        "quantity": 1,
                        "price": "0",
                        "deliverysystem_id": self.systems["jita"].id,
                        "notes": "Corp Spare Stock",
                    }
                ),
                content_type="application/json",
            )
        self.assertEqual(resp_corp.status_code, 201)
        self.assertEqual(resp_corp.json()["order"]["character_name"], "Manager Prime")

        # Non-manager cannot create manual orders
        self.client.force_login(self.users["buyer"])
        resp_denied = self.client.post(
            create_url, data="{}", content_type="application/json"
        )
        self.assertEqual(resp_denied.status_code, 302)


class ViewsTemplatesAndI18nTests(TestCase):
    """Tests for GeorgeForge views, DataTables 2 templates, and localization (#26)."""

    @classmethod
    def setUpTestData(cls):
        fixtures = _create_base_fixtures()
        cls.types = fixtures["types"]
        cls.systems = fixtures["systems"]
        cls.delivery_systems = fixtures["delivery_systems"]
        cls.users = fixtures["users"]
        cls.for_sale = ForSale.objects.create(
            eve_type=cls.types["cerberus"],
            description="Doctrine heavy assault cruiser",
            price=Decimal("250000000.00"),
            deposit=Decimal("50000000.00"),
        )

    def test_views_return_200(self):
        self.client.force_login(self.users["manager"])

        for name in (
            "georgeforge:store",
            "georgeforge:my_orders",
            "georgeforge:all_orders",
            "georgeforge:bulk_import_form",
        ):
            resp = self.client.get(reverse(name))
            self.assertEqual(resp.status_code, 200, f"{name} did not return 200")

        # Checkout requires a valid cart in the session.
        session = self.client.session
        session[CHECKOUT_SESSION_KEY] = {
            "items": [{"for_sale_id": self.for_sale.id, "quantity": 1}],
            "deliverysystem_id": self.systems["jita"].id,
            "notes": "Test checkout note",
            "voucher_code": "",
            "affiliation_id": None,
            "on_behalf": False,
        }
        session.save()

        resp_checkout = self.client.get(reverse("georgeforge:checkout"))
        self.assertEqual(resp_checkout.status_code, 200)

    def test_orders_pages_render_datatables_2_without_legacy_assets(self):
        self.client.force_login(self.users["manager"])

        # My Orders uses responsive DataTables 2 + orders-table.js
        resp_mine = self.client.get(reverse("georgeforge:my_orders"))
        self.assertEqual(resp_mine.status_code, 200)
        mine_templates = {t.name for t in resp_mine.templates if t.name}
        self.assertIn("bundles/datatables-2-js-bs5.html", mine_templates)
        self.assertIn("bundles/datatables-2-responsive-js.html", mine_templates)
        self.assertIn("bundles/datatables-2-css-bs5.html", mine_templates)
        self.assertIn("bundles/datatables-2-responsive-css.html", mine_templates)
        self.assertNotIn("bundles/datatables-js-bs5.html", mine_templates)

        mine_html = resp_mine.content.decode("utf-8")
        self.assertIn("<tbody></tbody>", mine_html)
        self.assertIn("data-gf-status-filter", mine_html)
        self.assertIn("georgeforge/js/orders-table.js", mine_html)
        self.assertNotIn("x-editable", mine_html)
        self.assertNotIn("bootstrap-editable", mine_html)

        # Manage Orders uses spreadsheet-style DataTables 2 + manage-orders.js
        resp_all = self.client.get(reverse("georgeforge:all_orders"))
        self.assertEqual(resp_all.status_code, 200)
        all_templates = {t.name for t in resp_all.templates if t.name}
        self.assertIn("bundles/datatables-2-js-bs5.html", all_templates)
        self.assertIn("bundles/datatables-2-css-bs5.html", all_templates)
        self.assertIn("georgeforge/bundles/tom-select-js.html", all_templates)
        self.assertIn("georgeforge/bundles/tom-select-css.html", all_templates)
        self.assertNotIn("bundles/datatables-js-bs5.html", all_templates)

        all_html = resp_all.content.decode("utf-8")
        self.assertIn("table-manage-orders", all_html)
        self.assertIn("gf-summary-bar", all_html)
        self.assertIn("gf-bulk-bar", all_html)
        self.assertIn("gf-create-order-modal", all_html)
        self.assertIn("gf-export-csv", all_html)
        self.assertIn("gf-filter-build-id-min", all_html)
        self.assertIn("gf-filter-build-id-max", all_html)
        self.assertIn(reverse("georgeforge:orders_export_csv"), all_html)
        self.assertIn("georgeforge/js/manage-orders.js", all_html)
        self.assertIn(reverse("georgeforge:javascript-catalog"), all_html)
        self.assertNotIn("x-editable", all_html)
        self.assertNotIn("bootstrap-editable", all_html)

        resp_jsi18n = self.client.get(reverse("georgeforge:javascript-catalog"))
        self.assertEqual(resp_jsi18n.status_code, 200)
        self.assertIn("gettext", resp_jsi18n.content.decode("utf-8"))

    def test_georgeforge_config_dt_language_url_en_and_de(self):
        self.client.force_login(self.users["buyer"])
        url = reverse("georgeforge:my_orders")
        pattern = re.compile(r'dtLanguageUrl:\s*("[^"]*")')

        with override("en"):
            resp_en = self.client.get(url, HTTP_ACCEPT_LANGUAGE="en")
        self.assertEqual(resp_en.status_code, 200)
        html_en = resp_en.content.decode("utf-8")
        self.assertIn("window.GEORGEFORGE_CONFIG", html_en)
        match_en = pattern.search(html_en)
        self.assertIsNotNone(match_en)
        self.assertEqual(json.loads(match_en.group(1)), "")

        with override("de"):
            resp_de = self.client.get(url, HTTP_ACCEPT_LANGUAGE="de")
        self.assertEqual(resp_de.status_code, 200)
        html_de = resp_de.content.decode("utf-8")
        self.assertIn("window.GEORGEFORGE_CONFIG", html_de)
        match_de = pattern.search(html_de)
        self.assertIsNotNone(match_de)
        self.assertTrue(
            json.loads(match_de.group(1)).endswith("de-DE.json"),
            f"Unexpected dtLanguageUrl: {match_de.group(1)}",
        )

    def test_static_js_files_have_no_django_template_tags(self):
        js_dir = Path(__file__).resolve().parents[1] / "static" / "georgeforge" / "js"
        js_files = sorted(js_dir.glob("*.js"))
        self.assertTrue(len(js_files) > 0, "Expected static JS files to exist")
        for js_file in js_files:
            content = js_file.read_text(encoding="utf-8")
            self.assertNotIn(
                "{{",
                content,
                f"Unexpected Django variable tag in {js_file.name}",
            )
            self.assertNotIn(
                "{%",
                content,
                f"Unexpected Django block tag in {js_file.name}",
            )

    def test_store_unlocalizes_data_price_and_sort_attributes(self):
        self.client.force_login(self.users["buyer"])
        ForSale.objects.create(
            eve_type=self.types["rifter"],
            description="Decimal test ship",
            price=Decimal("123456.75"),
            deposit=Decimal("2500.50"),
        )
        with override("de"):
            resp = self.client.get(
                reverse("georgeforge:store"), HTTP_ACCEPT_LANGUAGE="de"
            )
        self.assertEqual(resp.status_code, 200)
        html = resp.content.decode("utf-8")
        self.assertIn('data-price="123456.75"', html)
        self.assertIn('data-deposit="2500.50"', html)
        self.assertIn('data-sort="123456.75"', html)
        self.assertIn('data-sort="2500.50"', html)

    def test_datatables_requests_use_compact_query_params(self):
        js_dir = Path(__file__).resolve().parents[1] / "static" / "georgeforge" / "js"
        common_js = (js_dir / "common.js").read_text(encoding="utf-8")
        manage_js = (js_dir / "manage-orders.js").read_text(encoding="utf-8")
        orders_js = (js_dir / "orders-table.js").read_text(encoding="utf-8")

        self.assertIn("function compactDataTablesParams(", common_js)
        self.assertIn("compactDataTablesParams,", common_js)
        self.assertIn("return gf.compactDataTablesParams(d, extra);", manage_js)
        self.assertIn("return gf.compactDataTablesParams(d, extra);", orders_js)

    def test_manage_orders_avoids_darkly_incompatible_classes_and_vars(self):
        self.client.force_login(self.users["manager"])
        resp = self.client.get(reverse("georgeforge:all_orders"))
        self.assertEqual(resp.status_code, 200)
        html = resp.content.decode("utf-8")

        # Alliance Auth's Bootswatch Darkly theme leaves --bs-tertiary-bg /
        # --bs-secondary-bg at light values while --bs-body-color is white,
        # and uses dark #444 for .btn-outline-secondary (and Materia uses #fff).
        self.assertNotIn("bg-body-tertiary", html)
        self.assertNotIn("bg-body-secondary", html)
        self.assertNotIn("btn-outline-secondary", html)

        # georgeforge.css must load after Tom Select CSS so theme overrides apply
        self.assertLess(
            html.index("tom-select.bootstrap5.min.css"),
            html.index("georgeforge/css/georgeforge.css"),
        )

        css_path = (
            Path(__file__).resolve().parents[1]
            / "static"
            / "georgeforge"
            / "css"
            / "georgeforge.css"
        )
        css = css_path.read_text(encoding="utf-8")
        self.assertNotIn("var(--bs-tertiary-bg)", css)
        self.assertNotIn("var(--bs-secondary-bg)", css)

        manage_js_path = (
            Path(__file__).resolve().parents[1]
            / "static"
            / "georgeforge"
            / "js"
            / "manage-orders.js"
        )
        manage_js = manage_js_path.read_text(encoding="utf-8")
        self.assertNotIn("btn-outline-secondary", manage_js)
