"""Template tags for georgeforge"""

# Django
from django import template
from django.templatetags.static import static
from django.utils.translation import gettext_lazy as _

# George Forge
from georgeforge import app_settings

register = template.Library()


@register.filter
def has_discord_linked(user):
    """Check if user has discord linked using get_discord_user_id"""
    if not app_settings.discord_bot_active():
        return True

    try:
        # Third Party
        from aadiscordbot.cogs.utils.exceptions import NotAuthenticated
        from aadiscordbot.utils.auth import get_discord_user_id

        get_discord_user_id(user)
        return True
    except NotAuthenticated:
        return False
    except ImportError:
        return True


def evetype_icon_url(eve_type_id: int) -> str:
    """Return the EVE image server icon URL for an eve_type ID."""
    return f"https://images.evetech.net/types/{eve_type_id}/icon?size=64"


def evetype_pip_url(meta_group_id) -> str | None:
    """Return the static pip overlay URL for an eve_type meta group, or None."""
    if meta_group_id is None or meta_group_id == 1:
        return None
    return static(f"georgeforge/img/{int(meta_group_id)}.png")


@register.filter
def evetype_icon(eve_type, size=32):
    """Take an eve_type object and return an image HTML element of its icon WITH an item level overlay"""
    base_icon_url = evetype_icon_url(eve_type.id)
    pip_url = evetype_pip_url(getattr(eve_type, "meta_group_id_raw", None))
    pip = f'<img class="pip" src="{pip_url}" />' if pip_url else ""

    return f'{pip}<img height="{size}" width="{size}" src="{base_icon_url}" alt="{_("Item Icon")}" />'
