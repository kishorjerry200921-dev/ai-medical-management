from django.core.management.base import BaseCommand
from django.utils import timezone

from clinic.models import SystemActivity, SystemNotification


class Command(BaseCommand):
    help = "Make due in-app notifications available to their recipients."

    def handle(self, *args, **options):
        now = timezone.now()
        due_notifications = SystemNotification.objects.filter(
            sent_at__isnull=True,
            scheduled_for__isnull=False,
            scheduled_for__lte=now,
        )
        notification_count = due_notifications.count()
        due_notifications.update(sent_at=now)
        if notification_count:
            SystemActivity.objects.create(
                action="notifications.scheduled_sent",
                summary=f"Published {notification_count} scheduled notification(s).",
            )
        self.stdout.write(self.style.SUCCESS(f"Published {notification_count} scheduled notification(s)."))
