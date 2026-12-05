"""add report_tokens table

Revision ID: g7b8c9d007
Revises: f6a7b8c006
Create Date: 2026-12-05 17:02:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "g7b8c9d007"
down_revision = "f6a7b8c006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "report_tokens",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("token", sa.String(length=64), nullable=False),
        sa.Column("agency_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("client_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("month", sa.Integer(), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("views_count", sa.Integer(), nullable=False, server_default=sa.text("0")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["agency_id"], ["agencies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["client_id"], ["clients.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_report_tokens_token"), "report_tokens", ["token"], unique=True)
    op.create_index(op.f("ix_report_tokens_agency_id"), "report_tokens", ["agency_id"], unique=False)
    op.create_index(op.f("ix_report_tokens_client_id"), "report_tokens", ["client_id"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_report_tokens_client_id"), table_name="report_tokens")
    op.drop_index(op.f("ix_report_tokens_agency_id"), table_name="report_tokens")
    op.drop_index(op.f("ix_report_tokens_token"), table_name="report_tokens")
    op.drop_table("report_tokens")
