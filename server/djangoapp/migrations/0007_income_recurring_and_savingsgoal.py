# Generated for Phase 4: Recurring Income & Savings Goals

import django.core.validators
import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def apply_phase4_schema_safely(apps, schema_editor):
    """Idempotently add recurring fields to djangoapp_income and create djangoapp_savingsgoal."""
    connection = schema_editor.connection
    Income = apps.get_model('djangoapp', 'Income')
    SavingsGoal = apps.get_model('djangoapp', 'SavingsGoal')

    with connection.cursor() as cursor:
        existing_tables = set(connection.introspection.table_names(cursor))

        if 'djangoapp_income' in existing_tables:
            existing_cols = {
                col.name
                for col in connection.introspection.get_table_description(
                    cursor, 'djangoapp_income'
                )
            }
            if 'is_recurring' not in existing_cols:
                schema_editor.add_field(Income, Income._meta.get_field('is_recurring'))

            existing_cols = {
                col.name
                for col in connection.introspection.get_table_description(
                    cursor, 'djangoapp_income'
                )
            }
            if 'recurrence' not in existing_cols:
                schema_editor.add_field(Income, Income._meta.get_field('recurrence'))

        if 'djangoapp_savingsgoal' not in existing_tables:
            schema_editor.create_model(SavingsGoal)


class Migration(migrations.Migration):
    atomic = False

    dependencies = [
        ('djangoapp', '0006_alter_budget_unique_together'),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        # 1. Advance Django's in-memory model state first so RunPython receives SavingsGoal & new Income fields
        migrations.SeparateDatabaseAndState(
            database_operations=[],
            state_operations=[
                migrations.AddField(
                    model_name='income',
                    name='is_recurring',
                    field=models.BooleanField(default=False),
                ),
                migrations.AddField(
                    model_name='income',
                    name='recurrence',
                    field=models.CharField(
                        blank=True,
                        choices=[
                            ('weekly', 'Weekly'),
                            ('biweekly', 'Bi-weekly'),
                            ('monthly', 'Monthly'),
                            ('yearly', 'Yearly'),
                        ],
                        max_length=15,
                        null=True,
                    ),
                ),
                migrations.CreateModel(
                    name='SavingsGoal',
                    fields=[
                        ('id', models.AutoField(primary_key=True, serialize=False)),
                        ('name', models.CharField(max_length=120)),
                        (
                            'target_amount',
                            models.DecimalField(
                                decimal_places=2,
                                max_digits=12,
                                validators=[django.core.validators.MinValueValidator(0)],
                            ),
                        ),
                        (
                            'current_amount',
                            models.DecimalField(
                                decimal_places=2,
                                default=0,
                                max_digits=12,
                                validators=[django.core.validators.MinValueValidator(0)],
                            ),
                        ),
                        ('target_date', models.DateField(blank=True, null=True)),
                        ('icon', models.CharField(default='🎯', max_length=16)),
                        ('color', models.CharField(default='#22c55e', max_length=20)),
                        ('notes', models.CharField(blank=True, default='', max_length=255)),
                        ('is_completed', models.BooleanField(default=False)),
                        ('created_at', models.DateTimeField(auto_now_add=True)),
                        (
                            'user',
                            models.ForeignKey(
                                on_delete=django.db.models.deletion.CASCADE,
                                related_name='savings_goals',
                                to=settings.AUTH_USER_MODEL,
                            ),
                        ),
                    ],
                    options={
                        'ordering': ['is_completed', '-created_at'],
                    },
                ),
            ],
        ),
        # 2. Apply DDL idempotently outside an atomic transaction (required for MySQL/TiDB DDL)
        migrations.RunPython(apply_phase4_schema_safely, migrations.RunPython.noop, atomic=False),
    ]
