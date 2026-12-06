# Generated manually for GeorgeForge Order spreadsheet parity fields

# Standard Library
from decimal import Decimal

# Django
import django.core.validators
import django.utils.timezone
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("georgeforge", "0005_order_indexes"),
    ]

    operations = [
        migrations.AddField(
            model_name="order",
            name="created_at",
            field=models.DateTimeField(
                db_index=True,
                default=django.utils.timezone.now,
                help_text="Date and time the order was placed",
                verbose_name="Order Date",
            ),
        ),
        migrations.AddField(
            model_name="order",
            name="delivered_at",
            field=models.DateField(
                blank=True,
                db_index=True,
                help_text="Date when the order was delivered",
                null=True,
                verbose_name="Delivery Date",
            ),
        ),
        migrations.AddField(
            model_name="order",
            name="deposit_taken_from_master",
            field=models.BooleanField(
                db_index=True,
                default=False,
                help_text=(
                    "Whether the deposit has been reconciled from the Master wallet"
                ),
                verbose_name="Deposit taken from Master",
            ),
        ),
        migrations.AddField(
            model_name="order",
            name="profit_percent",
            field=models.DecimalField(
                blank=True,
                decimal_places=2,
                help_text="Profit margin percentage for this order",
                max_digits=5,
                null=True,
                validators=[django.core.validators.MinValueValidator(Decimal("0"))],
                verbose_name="Profit %",
            ),
        ),
        migrations.AlterField(
            model_name="order",
            name="status",
            field=models.IntegerField(
                choices=[
                    (10, "Pending"),
                    (20, "Awaiting Deposit"),
                    (25, "Deposit Received"),
                    (30, "Building Parts"),
                    (35, "Building Hull"),
                    (40, "Contract Up"),
                    (50, "Delivered"),
                    (60, "Rejected"),
                ],
                verbose_name="Status",
            ),
        ),
        migrations.AddIndex(
            model_name="order",
            index=models.Index(fields=["-created_at"], name="gf_order_created_at_idx"),
        ),
        migrations.AddIndex(
            model_name="order",
            index=models.Index(
                fields=["delivered_at"], name="gf_order_delivered_at_idx"
            ),
        ),
    ]
