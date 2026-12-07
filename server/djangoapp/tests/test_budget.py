import json
from decimal import Decimal
from unittest.mock import patch

from django.urls import reverse
from django.utils import timezone

from djangoapp.models.models import Budget
from djangoapp.views.dashboard_views import compute_spending_by_category
from djangoapp.views.budgets_views import get_budgets_data

from .test_base import BaseTestCase
from .test_api_backend import TestApiBackend

class BudgetModelTests(BaseTestCase):
    def test_create_budget_usual(self):
        budget = self.create_budget()
        self.assertTrue(budget.is_active)
        self.assertTrue(budget.is_recurring)
        self.assertFalse(budget.is_shared)

    def test_str_representation(self):
        budget = self.create_budget()
        self.assertEqual(str(budget), f"Category: {budget.category} by {budget.user.username}")

    def test_unique_category_per_user_enforced(self):
        self.create_budget()
        with self.assertRaises(Exception):
            from django.db import transaction
            with transaction.atomic():
                Budget.objects.create(
                    user=self.user1, category='Entertainment', amount=Decimal('500'),
                    period_start=self.today,
                    period_end=self.today + timezone.timedelta(days=10)
                )

    def test_same_category_different_users_allowed(self):
        self.create_budget()
        budget2 = Budget.objects.create(
            user=self.user2, category='Entertainment', amount=Decimal('500'),
            period_start=self.today,
            period_end=self.today + timezone.timedelta(days=10)
        )
        self.assertEqual(budget2.category, 'Entertainment')

    def test_negative_amount_fails_validation(self):
        budget = Budget(
            user=self.user1, category='Travel', amount=Decimal('-100'),
            period_start=self.today, period_end=self.today + timezone.timedelta(days=10)
        )
        with self.assertRaises(Exception):
            budget.full_clean()  # This will raise a ValidationError for negative amount

    def test_invalid_recurrence_choice_fails_validation(self):
        budget = Budget(
            user=self.user1, category='Travel', amount=Decimal('100'),
            period_start=self.today, period_end=self.today + timezone.timedelta(days=30),
            recurrence='biweekly'  # Invalid choice
        )
        with self.assertRaises(Exception):
            budget.full_clean()  # This will raise a ValidationError for invalid recurrence choice
    
    def test_recurrence_can_be_null(self):
        budget = Budget.objects.create(
            user=self.user1, category='Travel', amount=Decimal('100'),
            period_start=self.today, period_end=self.today + timezone.timedelta(days=30),
            recurrence=None  # Valid case
        )
        self.assertIsNone(budget.recurrence)


class BudgetAPITests(BaseTestCase):
    """
    These test the budgets_views.py endpoints, which now call the Node API
    over HTTP instead of the ORM. We intercept the underlying
    requests.get/post/patch/delete cals with an in-memory fake, so these
    stay unit tests -- no real Node service or MySQL connection needed.
    
    Because the views no longer touch Django's ORM at request time,
    assertions here check the fake API's in-memory store
    (self.test_api.resources[...]) rather than Budget.objects.
    """

    def setUp(self):
        super().setUp()
        self.client.force_login(self.user1)

        self.test_api = TestApiBackend()
        for verb in ("get", "post", "patch", "delete"):
            patcher = patch(
                f"djangoapp.restapi.requests.{verb}",
                side_effect=getattr(self.test_api, verb),
            )
            patcher.start()
            self.addCleanup(patcher.stop)

    def _seed_budget(self, **overrides):
        row = {
            "user_id": self.user1.id,
            "category": "Entertainment",
            "amount": "1000.00",
            "period_start": self.today.isoformat(),
            "period_end": (self.today + timezone.timedelta(days=30)).isoformat(),
            "recurrence": "monthly",
            "is_active": True,
            "is_recurring": True,
            "is_shared": False,
        }
        row.update(overrides)
        return self.test_api.seed("budgets", row)

    def test_get_budgets_requires_auth(self):
        self.client.logout()
        response = self.client.get(reverse('djangoapp:budget_list'))
        self.assertEqual(response.status_code, 401)

    def test_create_budget_returns_active_budgets(self):
        self._seed_budget()
        response = self.client.get(reverse('djangoapp:budget_list'))
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(len(data['budgets']), 1)

    def test_dashboard_budget_summary_reflects_currently_active_budgets(self):
        # Currently active budget for the last 7 days -> next 23 days
        self._seed_budget(
            category="Entertainment",
            amount="800.00",
            period_start=(self.today - timezone.timedelta(days=7)).isoformat(),
            period_end=(self.today + timezone.timedelta(days=23)).isoformat(),
            is_active=True,
        )
        # Deactivated historical budget from last month
        self._seed_budget(
            category="Entertainment",
            amount="800.00",
            period_start=(self.today - timezone.timedelta(days=38)).isoformat(),
            period_end=(self.today - timezone.timedelta(days=8)).isoformat(),
            is_active=False,
        )
        # Transaction inside the active budget's period -> counted
        self.test_api.seed("transactions", {
            "user_id": self.user1.id,
            "category": "Entertainment",
            "amount": "200.00",
            "date": self.today.isoformat(),
        })
        # Transaction within last 30 days, but BEFORE the active budget started -> NOT counted
        self.test_api.seed("transactions", {
            "user_id": self.user1.id,
            "category": "Entertainment",
            "amount": "750.00",
            "date": (self.today - timezone.timedelta(days=15)).isoformat(),
        })
        # Transaction in an unbudgeted category -> NOT counted
        self.test_api.seed("transactions", {
            "user_id": self.user1.id,
            "category": "UnbudgetedCategory",
            "amount": "999.00",
            "date": self.today.isoformat(),
        })

        summary = get_budgets_data(self.user1, "monthly")

        self.assertEqual(summary["total_budgeted"], 800.0)
        self.assertEqual(summary["total_spent"], 200.0)
        self.assertEqual(summary["remaining"], 600.0)
        self.assertFalse(summary["is_over"])

    def test_dashboard_categories_assign_subscription_payments_to_subscription_category(self):
        self.test_api.seed("subscriptions", {
            "user_id": self.user1.id,
            "name": "Streaming",
            "amount": "12.00",
            "category": "Entertainment",
            "status": "active",
        })
        self.test_api.seed("subscription-payments", {
            "user_id": self.user1.id,
            "subscription_id": 1,
            "amount": "12.00",
            "due_date": self.today.isoformat(),
        })
        self.test_api.seed("subscriptions", {
            "user_id": self.user1.id,
            "name": "Old streaming",
            "amount": "8.00",
            "category": "Entertainment",
            "status": "cancelled",
        })
        self.test_api.seed("subscription-payments", {
            "user_id": self.user1.id,
            "subscription_id": 2,
            "amount": "8.00",
            "due_date": self.today.isoformat(),
        })

        summary = compute_spending_by_category(self.user1, "monthly")

        self.assertEqual(summary["subscription_total"], 12.0)
        self.assertEqual(summary["total"], 12.0)
        self.assertEqual(summary["categories"][0]["category"], "Entertainment")
        self.assertEqual(summary["categories"][0]["subscriptions"], 12.0)

    def test_get_budget_detail_success(self):
        budget = self._seed_budget()
        response = self.client.get(
            reverse('djangoapp:budget_detail', kwargs={'budget_id': budget['id']})
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['budget']['category'], 'Entertainment')

    def test_get_budget_detail_not_found(self):
        response = self.client.get(reverse('djangoapp:budget_detail', kwargs={'budget_id': 9999}))
        self.assertEqual(response.status_code, 404)

    def test_get_budget_detail_now_owned_by_user(self):
        """
        New coverage for the gateway architecture: the generic Node API has
        no concept of "this user's budgets" -- ownership is now enforced
        explicitly in the view. This is the regression test for that check.
        """
        budget = self._seed_budget(user_id=self.user2.id)
        response = self.client.get(
            reverse('djangoapp:budget_detail', kwargs={'budget_id': budget['id']})
        )
        self.assertEqual(response.status_code, 404)

    def test_budget_create_endpoint(self):
        payload = {
            'category': 'Food',
            'amount': 300,
            'period_start': self.today.isoformat(),
            'period_end': (self.today + timezone.timedelta(days=30)).isoformat(),
        }
        response = self.client.post(
            reverse('djangoapp:budget_create'), data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(response.status_code, 201)
        created = self.test_api.resources['budgets']
        self.assertTrue(
            any(b['category'] == 'Food' and b['user_id'] == self.user1.id for b in created)
        )

    def test_budget_create_endpoint_missing_field(self):
        payload = {'category': 'Food'}
        response = self.client.post(
            reverse('djangoapp:budget_create'), data=json.dumps(payload), content_type='application/json'
        )
        self.assertEqual(response.status_code, 400)

    def test_update_budget_endpoint_success(self):
        budget = self._seed_budget()
        response = self.client.patch(
            reverse('djangoapp:budget_update', kwargs={'budget_id': budget['id']}),
            data=json.dumps({'amount': 1500}), content_type='application/json'
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['budget']['amount'], 1500.00)

    def test_update_budget_endpoint_not_found(self):
        response = self.client.patch(
            reverse('djangoapp:budget_update', kwargs={'budget_id': 9999}),
            data=json.dumps({'amount': 1500}), content_type='application/json'
        )
        self.assertEqual(response.status_code, 404)
    
    def test_toggle_recurring_endpoint(self):
        budget = self._seed_budget()
        response = self.client.patch(
            reverse('djangoapp:toggle_budget_recurring', kwargs={'budget_id': budget['id']}),
            data=json.dumps({'is_recurring': False}), content_type='application/json'
        )
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()['budget']['is_recurring'])

    def test_budget_delete_endpoint(self):
        budget = self._seed_budget()
        response = self.client.delete(
            reverse('djangoapp:budget_delete', kwargs={'budget_id': budget['id']}))
        self.assertEqual(response.status_code, 200)
        self.assertFalse(
            any(b['id'] == budget['id'] for b in self.test_api.resources['budgets'])
        )

    def test_budget_delete_endpoint_not_found(self):
        response = self.client.delete(reverse('djangoapp:budget_delete', kwargs={'budget_id': 9999}))
        self.assertEqual(response.status_code, 404)
