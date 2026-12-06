# Standard Library
from decimal import ROUND_DOWN, Decimal, InvalidOperation

# Django
from django import forms
from django.contrib.auth.models import User
from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

# Alliance Auth (External Libs)
from eve_sde.models import ItemType

# George Forge
# GeorgeForge
from georgeforge.models import DeliverySystem, Order


def first_form_error(form: forms.Form) -> str:
    """Return the first human-readable validation error message from a bound form."""
    for errors in form.errors.values():
        if errors:
            return str(errors[0])
    return str(_("Invalid input"))


class FlexibleDecimalField(forms.DecimalField):
    """DecimalField that strips commas/whitespace (and optional trailing '%')."""

    def __init__(self, *args, strip_percent: bool = False, **kwargs):
        self.strip_percent = strip_percent
        super().__init__(*args, **kwargs)

    def to_python(self, value):
        if value in self.empty_values:
            return None
        text = str(value).replace(",", "").strip()
        if self.strip_percent:
            text = text.rstrip("%").strip()
        if text == "":
            return None
        try:
            dec = Decimal(text)
        except (InvalidOperation, ValueError, TypeError):
            raise ValidationError(self.error_messages["invalid"], code="invalid")
        if not dec.is_finite():
            raise ValidationError(self.error_messages["invalid"], code="invalid")
        if self.decimal_places is not None:
            quant = Decimal(10) ** -self.decimal_places
            dec = dec.quantize(quant, rounding=ROUND_DOWN)
        return super().to_python(dec)


class StrictBooleanField(forms.Field):
    """Boolean field that parses JSON booleans and explicit yes/no/1/0/true/false strings."""

    TRUE_VALUES = {"1", "true", "yes", "on"}
    FALSE_VALUES = {"0", "false", "no", "off"}

    def to_python(self, value):
        if value is None or value == "":
            return None
        if isinstance(value, bool):
            return value
        text = str(value).strip().lower()
        if text in self.TRUE_VALUES:
            return True
        if text in self.FALSE_VALUES:
            return False
        raise ValidationError(_("Invalid boolean value"), code="invalid")


class ISODateField(forms.DateField):
    """DateField accepting strict YYYY-MM-DD ISO dates."""

    def __init__(self, *args, **kwargs):
        kwargs.setdefault("input_formats", ["%Y-%m-%d"])
        super().__init__(*args, **kwargs)


class BulkImportStoreItemsForm(forms.Form):
    """Bulk store item CSV import form."""

    MODE_CLEAR_AND_INSERT = "clear_and_insert"
    MODE_ADDITIVE = "additive"

    IMPORT_MODE_CHOICES = [
        (
            MODE_CLEAR_AND_INSERT,
            _(
                "Clear and Insert: removes all current items from the shop "
                "before importing, so the shop exactly matches the CSV."
            ),
        ),
        (
            MODE_ADDITIVE,
            _(
                "Additive: only adds or updates the items in the CSV. "
                "Existing items not mentioned in the CSV are left unchanged."
            ),
        ),
    ]

    import_mode = forms.ChoiceField(
        label=_("Import Mode"),
        choices=IMPORT_MODE_CHOICES,
        initial=MODE_ADDITIVE,
        widget=forms.RadioSelect,
    )

    data = forms.CharField(
        label=_("CSV Paste"),
        empty_value=_("Item Name,Description,Price,Deposit"),
        widget=forms.Textarea(
            attrs={
                "rows": "15",
                "placeholder": _("Item Name,Description,Price,Deposit"),
            }
        ),
    )


class OrderPatchForm(forms.Form):
    """Validates partial inline updates to one or more editable Order fields."""

    EDITABLE_FIELDS = frozenset(
        {
            "status",
            "paid",
            "price",
            "quantity",
            "profit_percent",
            "deposit_taken_from_master",
            "created_at",
            "delivered_at",
            "estimated_delivery_date",
            "deliverysystem_id",
            "notes",
        }
    )

    status = forms.TypedChoiceField(
        coerce=int,
        empty_value=None,
        choices=Order.OrderStatus.choices,
        required=False,
        error_messages={"invalid_choice": _("Not a valid status")},
    )
    paid = FlexibleDecimalField(
        min_value=Decimal("0"),
        max_digits=25,
        decimal_places=2,
        required=False,
        error_messages={
            "invalid": _("Invalid paid amount"),
            "min_value": _("Negative payment not allowed"),
            "max_digits": _("Amount is too large"),
        },
    )
    price = FlexibleDecimalField(
        min_value=Decimal("0"),
        max_digits=15,
        decimal_places=2,
        required=False,
        error_messages={
            "invalid": _("Invalid price"),
            "min_value": _("Price cannot be negative"),
            "max_digits": _("Price is too large"),
        },
    )
    quantity = forms.IntegerField(
        min_value=1,
        required=False,
        error_messages={
            "invalid": _("Invalid quantity"),
            "min_value": _("Minimum quantity is 1"),
        },
    )
    profit_percent = FlexibleDecimalField(
        min_value=Decimal("0"),
        max_value=Decimal("999.99"),
        max_digits=5,
        decimal_places=2,
        strip_percent=True,
        required=False,
        error_messages={
            "invalid": _("Invalid profit percentage"),
            "min_value": _("Profit percentage must be between 0 and 999.99"),
            "max_value": _("Profit percentage must be between 0 and 999.99"),
            "max_digits": _("Profit percentage must be between 0 and 999.99"),
        },
    )
    deposit_taken_from_master = StrictBooleanField(required=False)
    created_at = ISODateField(
        required=False,
        error_messages={"invalid": _("Invalid order date")},
    )
    delivered_at = ISODateField(
        required=False,
        error_messages={"invalid": _("Invalid delivery date")},
    )
    estimated_delivery_date = forms.CharField(
        max_length=50,
        required=False,
        error_messages={
            "max_length": _("Estimated delivery date cannot exceed 50 characters")
        },
    )
    deliverysystem_id = forms.IntegerField(
        required=False,
        error_messages={"invalid": _("Invalid system ID")},
    )
    notes = forms.CharField(
        max_length=4096,
        required=False,
        error_messages={"max_length": _("Notes cannot exceed 4096 characters")},
    )

    def __init__(self, data=None, *args, **kwargs):
        self.provided_fields = (
            set(data.keys()) & self.EDITABLE_FIELDS if isinstance(data, dict) else set()
        )
        super().__init__(data, *args, **kwargs)

    def clean_deliverysystem_id(self):
        system_id = self.cleaned_data.get("deliverysystem_id")
        if "deliverysystem_id" not in self.provided_fields:
            return None
        if system_id is None:
            raise ValidationError(_("Invalid system ID"))
        try:
            return (
                DeliverySystem.objects.select_related("system")
                .get(system_id=system_id, enabled=True)
                .system
            )
        except DeliverySystem.DoesNotExist:
            raise ValidationError(_("Invalid or disabled delivery system"))

    def clean(self):
        cleaned = super().clean()
        if not self.provided_fields:
            raise ValidationError(_("No editable fields provided"))

        # Non-nullable fields must have a value when explicitly included in the patch
        required_when_present = {
            "status": _("Invalid status value"),
            "paid": _("Invalid paid amount"),
            "price": _("Invalid price"),
            "quantity": _("Invalid quantity"),
            "created_at": _("Invalid order date"),
            "deposit_taken_from_master": _("Invalid boolean value"),
        }
        for field_name, msg in required_when_present.items():
            if (
                field_name in self.provided_fields
                and field_name not in self.errors
                and cleaned.get(field_name) is None
            ):
                self.add_error(field_name, msg)

        return cleaned


class OrderCreateForm(forms.Form):
    """Validates manual/off-store order creation from Manage Orders."""

    on_behalf = StrictBooleanField(required=False)
    user_id = forms.IntegerField(
        required=False,
        error_messages={"invalid": _("Pilot is required")},
    )
    eve_type_id = forms.IntegerField(
        required=True,
        error_messages={
            "required": _("Item is required"),
            "invalid": _("Item is required"),
        },
    )
    quantity = forms.IntegerField(
        min_value=1,
        required=False,
        initial=1,
        error_messages={
            "invalid": _("Invalid quantity"),
            "min_value": _("Minimum quantity is 1"),
        },
    )
    deliverysystem_id = forms.IntegerField(
        required=True,
        error_messages={
            "required": _("Delivery system is required"),
            "invalid": _("Delivery system is required"),
        },
    )
    price = FlexibleDecimalField(
        min_value=Decimal("0"),
        max_digits=15,
        decimal_places=2,
        required=False,
        error_messages={
            "invalid": _("Invalid price"),
            "min_value": _("Price cannot be negative"),
            "max_digits": _("Price is too large"),
        },
    )
    paid = FlexibleDecimalField(
        min_value=Decimal("0"),
        max_digits=25,
        decimal_places=2,
        required=False,
        error_messages={
            "invalid": _("Invalid deposit amount"),
            "min_value": _("Negative payment not allowed"),
            "max_digits": _("Amount is too large"),
        },
    )
    status = forms.TypedChoiceField(
        coerce=int,
        empty_value=None,
        choices=Order.OrderStatus.choices,
        required=False,
        error_messages={"invalid_choice": _("Not a valid status")},
    )
    created_at = ISODateField(
        required=False,
        error_messages={"invalid": _("Invalid order date")},
    )
    delivered_at = ISODateField(
        required=False,
        error_messages={"invalid": _("Invalid delivery date")},
    )
    deposit_taken_from_master = StrictBooleanField(required=False)
    profit_percent = FlexibleDecimalField(
        min_value=Decimal("0"),
        max_value=Decimal("999.99"),
        max_digits=5,
        decimal_places=2,
        strip_percent=True,
        required=False,
        error_messages={
            "invalid": _("Invalid profit percentage"),
            "min_value": _("Profit percentage must be between 0 and 999.99"),
            "max_value": _("Profit percentage must be between 0 and 999.99"),
            "max_digits": _("Profit percentage must be between 0 and 999.99"),
        },
    )
    estimated_delivery_date = forms.CharField(
        max_length=50,
        required=False,
        error_messages={
            "max_length": _("Estimated delivery date cannot exceed 50 characters")
        },
    )
    notes = forms.CharField(
        max_length=4096,
        required=False,
        error_messages={"max_length": _("Notes cannot exceed 4096 characters")},
    )

    def __init__(self, data=None, *args, **kwargs):
        self.has_profit_percent = isinstance(data, dict) and "profit_percent" in data
        super().__init__(data, *args, **kwargs)

    def clean_eve_type_id(self):
        eve_type_id = self.cleaned_data["eve_type_id"]
        try:
            return ItemType.objects.select_related("group").get(
                id=eve_type_id, published=1
            )
        except ItemType.DoesNotExist:
            raise ValidationError(_("Selected item was not found"))

    def clean_deliverysystem_id(self):
        system_id = self.cleaned_data["deliverysystem_id"]
        try:
            return (
                DeliverySystem.objects.select_related("system")
                .get(system_id=system_id, enabled=True)
                .system
            )
        except DeliverySystem.DoesNotExist:
            raise ValidationError(_("Invalid or disabled delivery system"))

    def clean(self):
        cleaned = super().clean()
        on_behalf = bool(cleaned.get("on_behalf"))
        cleaned["on_behalf"] = on_behalf
        cleaned["deposit_taken_from_master"] = bool(
            cleaned.get("deposit_taken_from_master")
        )
        if cleaned.get("quantity") is None and "quantity" not in self.errors:
            cleaned["quantity"] = 1
        if cleaned.get("paid") is None and "paid" not in self.errors:
            cleaned["paid"] = Decimal("0.00")

        if not on_behalf and "user_id" not in self.errors:
            user_id = cleaned.get("user_id")
            if user_id is None:
                self.add_error("user_id", _("Pilot is required"))
            else:
                try:
                    cleaned["order_user"] = User.objects.get(id=user_id, is_active=True)
                except User.DoesNotExist:
                    self.add_error("user_id", _("Selected pilot was not found"))

        return cleaned


class OrderBulkUpdateForm(forms.Form):
    """Validates bulk field updates across up to 200 selected orders."""

    SUPPORTED_FIELDS = (
        ("deposit_taken_from_master", "deposit_taken_from_master"),
        ("profit_percent", "profit_percent"),
        ("delivered_at", "delivered_at"),
        ("status", "status"),
    )

    field = forms.ChoiceField(
        choices=SUPPORTED_FIELDS,
        error_messages={"invalid_choice": _("Unsupported bulk update field")},
    )

    def __init__(self, payload=None, *args, **kwargs):
        self.raw_payload = payload if isinstance(payload, dict) else {}
        super().__init__(self.raw_payload, *args, **kwargs)

    def clean(self):
        cleaned = super().clean()
        raw_ids = self.raw_payload.get("order_ids")
        if not isinstance(raw_ids, list) or not raw_ids:
            raise ValidationError(_("Select at least one order"))
        if len(raw_ids) > 200:
            raise ValidationError(_("Cannot bulk update more than 200 orders at once"))
        try:
            cleaned["order_ids"] = list({int(oid) for oid in raw_ids})
        except (TypeError, ValueError):
            raise ValidationError(_("Invalid order IDs"))

        field = cleaned.get("field")
        if not field:
            return cleaned

        raw_value = self.raw_payload.get("value")
        patch_form = OrderPatchForm({field: raw_value})
        if not patch_form.is_valid():
            raise ValidationError(first_form_error(patch_form))
        cleaned["parsed_value"] = patch_form.cleaned_data[field]
        return cleaned


class OrdersDataQueryForm(forms.Form):
    """Validates DataTables 2 query parameters and Manage Orders filters."""

    scope = forms.ChoiceField(
        choices=[("mine", "mine"), ("all", "all")],
        error_messages={
            "required": _("Invalid scope"),
            "invalid_choice": _("Invalid scope"),
        },
    )
    bucket = forms.ChoiceField(
        choices=[("active", "active"), ("completed", "completed"), ("all", "all")],
        error_messages={
            "required": _("Invalid bucket"),
            "invalid_choice": _("Invalid bucket"),
        },
    )
    order_date_from = ISODateField(required=False)
    order_date_to = ISODateField(required=False)
    delivery_date_from = ISODateField(required=False)
    delivery_date_to = ISODateField(required=False)

    @staticmethod
    def _split_multi(querydict, name: str) -> list[str]:
        tokens: list[str] = []
        raw_list = (
            querydict.getlist(name)
            if hasattr(querydict, "getlist")
            else ([querydict[name]] if name in querydict else [])
        )
        for raw in raw_list:
            for token in str(raw).split(","):
                cleaned = token.strip()
                if cleaned:
                    tokens.append(cleaned)
        return tokens

    def clean(self):
        cleaned = super().clean()
        data = self.data

        # Parse multi-value status_filter (ignore invalid tokens gracefully)
        status_values: list[int] = []
        for token in self._split_multi(data, "status_filter"):
            try:
                val = int(token)
            except ValueError:
                continue
            if val in Order.OrderStatus.values and val not in status_values:
                status_values.append(val)
        cleaned["status_values"] = status_values

        # Parse multi-value group_filter (g:<id>, c:<id>, or plain <id>)
        cat_ids: list[int] = []
        group_ids: list[int] = []
        for token in self._split_multi(data, "group_filter"):
            if token.startswith("c:"):
                try:
                    cat_id = int(token[2:])
                except ValueError:
                    continue
                if cat_id not in cat_ids:
                    cat_ids.append(cat_id)
            else:
                raw_gid = token[2:] if token.startswith("g:") else token
                try:
                    gid = int(raw_gid)
                except ValueError:
                    continue
                if gid not in group_ids:
                    group_ids.append(gid)
        cleaned["cat_ids"] = cat_ids
        cleaned["group_ids"] = group_ids

        # Parse multi-value deposit_master_filter (yes / no; both or neither = All)
        deposit_tokens = {
            token.lower() for token in self._split_multi(data, "deposit_master_filter")
        } & {"yes", "no"}
        if deposit_tokens == {"yes"}:
            cleaned["deposit_taken_filter"] = True
        elif deposit_tokens == {"no"}:
            cleaned["deposit_taken_filter"] = False
        else:
            cleaned["deposit_taken_filter"] = None

        # DataTables pagination params (clamped safely)
        try:
            cleaned["draw"] = int(data.get("draw", 1))
        except (TypeError, ValueError):
            cleaned["draw"] = 1
        try:
            cleaned["start"] = max(0, int(data.get("start", 0)))
        except (TypeError, ValueError):
            cleaned["start"] = 0
        try:
            raw_length = int(data.get("length", 25))
        except (TypeError, ValueError):
            raw_length = 25
        cleaned["length"] = max(1, min(raw_length, 100))

        # Ignore malformed optional dates silently (keeps existing DataTables contract)
        for date_field in (
            "order_date_from",
            "order_date_to",
            "delivery_date_from",
            "delivery_date_to",
        ):
            if date_field in self.errors:
                del self.errors[date_field]
                cleaned[date_field] = None

        return cleaned
