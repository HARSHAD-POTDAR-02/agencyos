"""add copilot memory tables

Revision ID: h8c9d0e008
Revises: g7b8c9d007
Create Date: 2026-12-23 17:28:00.000000
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision = "h8c9d0e008"
down_revision = "g7b8c9d007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "copilot_threads",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("agency_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=True),
        sa.Column("active_entity_type", sa.String(length=64), nullable=True),
        sa.Column("active_entity_id", sa.String(length=64), nullable=True),
        sa.Column("active_entity_label", sa.String(length=255), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.text("true")),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["agency_id"], ["agencies.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_copilot_threads_agency_id"), "copilot_threads", ["agency_id"], unique=False)
    op.create_index(op.f("ix_copilot_threads_user_id"), "copilot_threads", ["user_id"], unique=False)
    op.create_index(op.f("ix_copilot_threads_is_active"), "copilot_threads", ["is_active"], unique=False)
    op.create_index(op.f("ix_copilot_threads_updated_at"), "copilot_threads", ["updated_at"], unique=False)

    op.create_table(
        "copilot_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("thread_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("role", sa.String(length=16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("links_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("pending_actions_json", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["thread_id"], ["copilot_threads.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_copilot_messages_thread_id"), "copilot_messages", ["thread_id"], unique=False)
    op.create_index(op.f("ix_copilot_messages_created_at"), "copilot_messages", ["created_at"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_copilot_messages_created_at"), table_name="copilot_messages")
    op.drop_index(op.f("ix_copilot_messages_thread_id"), table_name="copilot_messages")
    op.drop_table("copilot_messages")
    op.drop_index(op.f("ix_copilot_threads_updated_at"), table_name="copilot_threads")
    op.drop_index(op.f("ix_copilot_threads_is_active"), table_name="copilot_threads")
    op.drop_index(op.f("ix_copilot_threads_user_id"), table_name="copilot_threads")
    op.drop_index(op.f("ix_copilot_threads_agency_id"), table_name="copilot_threads")
    op.drop_table("copilot_threads")
