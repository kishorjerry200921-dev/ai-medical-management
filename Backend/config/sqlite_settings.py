import os

os.environ.setdefault("DJANGO_DEBUG", "true")

from .settings import *

DEBUG = True
DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": BASE_DIR / "careflow.sqlite3",
    }
}
CSRF_TRUSTED_ORIGINS = list(
    dict.fromkeys(
        CSRF_TRUSTED_ORIGINS
        + [
            "http://localhost:8000",
            "http://127.0.0.1:8000",
            "http://localhost:2009",
            "http://127.0.0.1:2009",
        ]
    )
)
CORS_ALLOWED_ORIGINS = list(
    dict.fromkeys(
        CORS_ALLOWED_ORIGINS
        + [
            "http://localhost:8000",
            "http://127.0.0.1:8000",
            "http://localhost:2009",
            "http://127.0.0.1:2009",
        ]
    )
)
