"""Helpers copied into separately built images (API, pipeline, the Terraform workflows' ops script) agree.

Sharing one copy would need a shared package in every build for a few lines each; instead this test runs the
same examples through every copy, so they cannot drift apart.
"""

import importlib.util
from pathlib import Path

from dwellwise_api.config import normalise_database_url
from dwellwise_api.names import name_key

ROOT = Path(__file__).resolve().parents[3]


def load(relative: str):
    spec = importlib.util.spec_from_file_location(relative.replace("/", "_"), ROOT / relative)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


EXAMPLES = {
    "Béal an Mhuirthead": "bealanmhuirthead",
    "Carrick-On-Shannon": "carrickonshannon",
    "Carrick on Shannon": "carrickonshannon",
    "  CORK City & Suburbs ": "corkcitysuburbs",
}


def test_the_api_folds_names_like_the_pipeline():
    pipeline = load("pipeline/dwellwise_pipeline/names.py")
    for raw, key in EXAMPLES.items():
        assert name_key(raw) == key
        assert pipeline.name_key(raw) == key


URLS = {
    "postgresql://postgres.ref:pa@ss:w/rd@host.example:5432/postgres": (
        "postgresql://postgres.ref:pa%40ss%3Aw%2Frd@host.example:5432/postgres"
    ),
    "postgresql://u:p%40x@h/db": "postgresql://u:p%40x@h/db",  # already encoded: left alone
    "postgresql://u@host/db": "postgresql://u@host/db",  # no password
    "postgresql://localhost/db": "postgresql://localhost/db",  # no credentials
    "not a url": "not a url",
}


def test_every_copy_encodes_a_database_password_the_same_way():
    copies = {
        "api": normalise_database_url,
        "pipeline": load("pipeline/dwellwise_pipeline/dburl.py").normalise,
        "ops": load("ops/dburl.py").normalise,
    }
    for raw, expected in URLS.items():
        assert {name: f(raw) for name, f in copies.items()} == dict.fromkeys(copies, expected), raw
