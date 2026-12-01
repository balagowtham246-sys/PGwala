import { useCallback } from 'react';
import { Alert, Linking, Platform, Share } from 'react-native';

import {
  buildMonthlyRentCsv,
  buildMonthlyRentSummaryText,
  buildWhatsAppReminderUrl,
  formatDueStatus,
  formatPaiseToRupees,
} from '@/lib/billing-utils';
import type { ResidentRentBillItem } from '@/services/billing.service';

import type { UnpaidReminderTarget } from './use-billing-derived-data';

interface UseBillingRemindersParams {
  propertyName: string;
  monthLabel: string;
  rentBills: ResidentRentBillItem[];
  unpaidReminderTargets: UnpaidReminderTarget[];
  duplicatePhoneResidentIds: Set<string>;
  showToast: (message: string) => void;
}

/**
 * Encapsulates WhatsApp payment reminders, bulk reminder copy/share,
 * and monthly rent report export (WhatsApp Summary & CSV).
 */
export function useBillingReminders({
  propertyName,
  monthLabel,
  rentBills,
  unpaidReminderTargets,
  duplicatePhoneResidentIds,
  showToast,
}: UseBillingRemindersParams) {
  const formatReminderMessage = useCallback(
    (
      residentName: string,
      amountPaise: number,
      billLabel: string,
      dueDateIso?: string | null
    ) => {
      const dueInfo = formatDueStatus(dueDateIso);
      const amountText = formatPaiseToRupees(amountPaise);
      return `Hi ${residentName}, reminder from ${propertyName}: your ${billLabel} of ${amountText} is pending${
        dueInfo ? ` (${dueInfo.label})` : ''
      }. Please pay and upload proof in the PGwala app.`;
    },
    [propertyName]
  );

  const handleSendReminder = useCallback(
    async (
      residentName: string,
      phoneNumber: string | null | undefined,
      amountPaise: number,
      billLabel: string,
      dueDateIso?: string | null
    ): Promise<boolean> => {
      const message = formatReminderMessage(
        residentName,
        amountPaise,
        billLabel,
        dueDateIso
      );
      const url = buildWhatsAppReminderUrl(phoneNumber, message);
      if (!url) {
        Alert.alert(
          'Phone Number Missing',
          `${residentName} does not have a valid 10-digit phone number saved. Add it in Edit Resident to send WhatsApp reminders.`
        );
        return false;
      }
      try {
        await Linking.openURL(url);
        return true;
      } catch {
        Alert.alert(
          'WhatsApp Unavailable',
          'Could not open WhatsApp on this device.'
        );
        return false;
      }
    },
    [formatReminderMessage]
  );

  const handleCopyAllReminders = useCallback(async () => {
    if (unpaidReminderTargets.length === 0) return;
    const summaryText = unpaidReminderTargets
      .map((t, idx) => {
        const flags: string[] = [];
        if (!buildWhatsAppReminderUrl(t.phoneNumber, 'x')) {
          flags.push('Missing phone');
        }
        if (duplicatePhoneResidentIds.has(t.residentId)) {
          flags.push('Duplicate phone');
        }
        const flagSuffix = flags.length > 0 ? ` [${flags.join(', ')}]` : '';
        const msg = formatReminderMessage(
          t.fullName,
          t.amountPaise,
          t.billLabel,
          t.dueDateIso
        );
        return `${idx + 1}. ${t.fullName} (Room ${t.roomNumber})${flagSuffix}\n${msg}`;
      })
      .join('\n\n');

    const fullText = `${propertyName} — ${monthLabel} Payment Reminders\n\n${summaryText}`;

    if (
      Platform.OS === 'web' &&
      typeof navigator !== 'undefined' &&
      navigator.clipboard?.writeText
    ) {
      try {
        await navigator.clipboard.writeText(fullText);
        showToast('All unpaid payment reminders copied to clipboard.');
        return;
      } catch {
        // Fall through to Share
      }
    }

    try {
      await Share.share({
        title: `${propertyName} — ${monthLabel} Reminders`,
        message: fullText,
      });
    } catch {
      Alert.alert(
        'Copy Failed',
        'Could not share or copy reminder messages on this device.'
      );
    }
  }, [
    unpaidReminderTargets,
    duplicatePhoneResidentIds,
    formatReminderMessage,
    propertyName,
    monthLabel,
    showToast,
  ]);

  const handleExportMonthlyReport = useCallback(() => {
    if (rentBills.length === 0) {
      Alert.alert(
        'Nothing to Export',
        `No rent bills found for ${monthLabel}.`
      );
      return;
    }

    const shareText = async (content: string, title: string) => {
      try {
        await Share.share({ message: content, title });
      } catch {
        Alert.alert(
          'Share Unavailable',
          'Could not open share sheet on this device.'
        );
      }
    };

    Alert.alert(
      `Export Rent Report (${monthLabel})`,
      `Choose a format to share for ${propertyName}:`,
      [
        {
          text: 'WhatsApp Summary',
          onPress: () =>
            void shareText(
              buildMonthlyRentSummaryText({
                propertyName,
                monthLabel,
                rentBills,
              }),
              `${propertyName} Rent Report (${monthLabel})`
            ),
        },
        {
          text: 'CSV Spreadsheet',
          onPress: () =>
            void shareText(
              buildMonthlyRentCsv({ propertyName, monthLabel, rentBills }),
              `${propertyName} Rent CSV (${monthLabel})`
            ),
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  }, [rentBills, monthLabel, propertyName]);

  return {
    handleSendReminder,
    handleCopyAllReminders,
    handleExportMonthlyReport,
  };
}
