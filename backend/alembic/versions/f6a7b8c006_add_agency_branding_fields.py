"""add agency branding fields

Revision ID: f6a7b8c006
Revises: e5f6a7b005
Create Date: 2026-12-05 03:38:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "f6a7b8c006"
down_revision = "e5f6a7b005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("agencies", sa.Column("logo_url", sa.String(length=1000), nullable=True))
    op.add_column("agencies", sa.Column("brand_color", sa.String(length=32), nullable=True))


def downgrade() -> None:
    op.drop_column("agencies", "brand_color")
    op.drop_column("agencies", "logo_url")
