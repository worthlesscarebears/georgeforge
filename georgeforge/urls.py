"""App URLs"""

# Django
from django.urls import path
from django.views.i18n import JavaScriptCatalog

# George Forge
from georgeforge import views

app_name: str = "georgeforge"

urlpatterns = [
    path(
        "jsi18n/",
        JavaScriptCatalog.as_view(packages=["georgeforge"]),
        name="javascript-catalog",
    ),
    path("store", views.store, name="store"),
    path("checkout", views.checkout, name="checkout"),
    path("checkout/prepare", views.checkout_prepare, name="checkout_prepare"),
    path("orders", views.my_orders, name="my_orders"),
    path("orders/all", views.all_orders, name="all_orders"),
    path("orders/all/export", views.orders_export_csv, name="orders_export_csv"),
    path("api/cart/checkout", views.cart_checkout_api, name="cart_checkout_api"),
    path("api/orders/data", views.orders_data, name="orders_data"),
    path("api/orders/create", views.order_create, name="order_create"),
    path("api/orders/bulk-update", views.order_bulk_update, name="order_bulk_update"),
    path(
        "api/orders/lookup/items",
        views.order_lookup_items,
        name="order_lookup_items",
    ),
    path(
        "api/orders/lookup/users",
        views.order_lookup_users,
        name="order_lookup_users",
    ),
    path(
        "api/orders/<int:order_id>",
        views.order_update,
        name="order_update",
    ),
    path("bulk_import_form", views.bulk_import_form, name="bulk_import_form"),
    path("bulk_import_form/export", views.export_offers, name="export_offers"),
    path("admin/tasks", views.admin_create_tasks, name="admin_create_tasks"),
]
