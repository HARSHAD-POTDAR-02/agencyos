"""add is_verified to users

Revision ID: d4e5f6a004
Revises: c3d4e5f6a003
Create Date: 2026-12-01 14:05:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d4e5f6a004"
down_revision: Union[str, None] = "c3d4e5f6a003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column("is_verified", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )


def downgrade() -> None:
    op.drop_column("users", "is_verified")
