"""add campaign_discussion_messages table

Revision ID: e5f6a7b005
Revises: d4e5f6a004
Create Date: 2026-12-04 22:02:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "e5f6a7b005"
down_revision: Union[str, Sequence[str], None] = "d4e5f6a004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "campaign_discussion_messages",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("agency_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "campaign_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("campaigns.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "author_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("author_name", sa.String(length=255), nullable=False),
        sa.Column("author_role", sa.String(length=64), nullable=False, server_default="member"),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_campaign_discussion_messages_agency_id", "campaign_discussion_messages", ["agency_id"])
    op.create_index("ix_campaign_discussion_messages_campaign_id", "campaign_discussion_messages", ["campaign_id"])
    op.create_index("ix_campaign_discussion_messages_created_at", "campaign_discussion_messages", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_campaign_discussion_messages_created_at", table_name="campaign_discussion_messages")
    op.drop_index("ix_campaign_discussion_messages_campaign_id", table_name="campaign_discussion_messages")
    op.drop_index("ix_campaign_discussion_messages_agency_id", table_name="campaign_discussion_messages")
    op.drop_table("campaign_discussion_messages")
