# Generated manually for GeorgeForge Order indexes

# Django
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("georgeforge", "0004_affiliationdiscount_items"),
    ]

    operations = [
        migrations.AddIndex(
            model_name="order",
            index=models.Index(fields=["status", "-id"], name="gf_order_status_id_idx"),
        ),
        migrations.AddIndex(
            model_name="order",
            index=models.Index(
                fields=["user", "status", "-id"], name="gf_order_user_status_id_idx"
            ),
        ),
    ]
