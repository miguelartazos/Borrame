import React, { useCallback, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, Switch } from 'react-native';
import { Stack } from 'expo-router';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { ChevronRight, ExternalLink, Globe, HelpCircle, Sparkles, Star } from 'lucide-react-native';
import { Pressable, ScrollView, Text, View } from '../src/tw';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLimitsStore } from '../src/features/limits/useLimitsStore';
import { useSettings } from '../src/store/useSettings';
import { EntitlementsService } from '../src/services/EntitlementsService';
import { analytics } from '../src/lib/analytics';
import { logger } from '../src/lib/logger';
import { colors } from '../src/ui';
import i18n from '../src/i18n';
import { a11yProps, testID } from '../src/lib/a11y';

const SUPPORT_EMAIL = 'support@swipeclean.app';
const PRIVACY_URL = 'https://swipeclean.app/privacy';
const TERMS_URL = 'https://swipeclean.app/terms';
const APP_STORE_SUBSCRIPTION_URL = 'https://apps.apple.com/account/subscriptions';
const APP_STORE_REVIEW_URL = 'itms-apps://itunes.apple.com/app/id0000000000?action=write-review';

const APP_VERSION = Constants.expoConfig?.version ?? '1.0.0';

type Language = 'en' | 'es';

export default function SettingsScreen() {
  const { t } = useTranslation();

  const isPro = useLimitsStore((s) => s.isPro);
  const remainingToday = useLimitsStore((s) => s.remainingToday);
  const validateProStatus = useLimitsStore((s) => s.validateProStatus);

  const language = useSettings((s) => s.language);
  const setLanguage = useSettings((s) => s.setLanguage);
  const hapticFeedback = useSettings((s) => s.hapticFeedback);
  const setHapticFeedback = useSettings((s) => s.setHapticFeedback);
  const confirmBeforeDelete = useSettings((s) => s.confirmBeforeDelete);
  const setConfirmBeforeDelete = useSettings((s) => s.setConfirmBeforeDelete);
  const autoSuggestKeeper = useSettings((s) => s.autoSuggestKeeper);
  const setAutoSuggestKeeper = useSettings((s) => s.setAutoSuggestKeeper);
  const autoPlayNext = useSettings((s) => s.autoPlayNext);
  const setAutoPlayNext = useSettings((s) => s.setAutoPlayNext);
  const analyticsOptIn = useSettings((s) => s.analyticsOptIn);
  const setAnalyticsOptIn = useSettings((s) => s.setAnalyticsOptIn);

  const [isRestoring, setIsRestoring] = useState(false);

  const handleLanguageChange = useCallback(
    (lang: Language) => {
      if (lang === language) return;
      setLanguage(lang);
      i18n.changeLanguage(lang).catch((error) => {
        logger.error('Failed to change language', error);
      });
    },
    [language, setLanguage]
  );

  const handleAnalyticsToggle = useCallback(
    (value: boolean) => {
      setAnalyticsOptIn(value);
      analytics.setOptIn(value);
    },
    [setAnalyticsOptIn]
  );

  const handleRestore = useCallback(async () => {
    if (isRestoring) return;
    setIsRestoring(true);
    try {
      const restored = await EntitlementsService.restorePro();
      const isValid = await validateProStatus();
      const message =
        restored?.isPro && isValid
          ? t('settings.subscription.restoreSuccess')
          : t('settings.subscription.restoreFailure');
      Alert.alert(t('common.success'), message);
    } catch (error) {
      logger.error('Restore failed', error);
      Alert.alert(t('common.error'), t('settings.subscription.restoreFailure'));
    } finally {
      setIsRestoring(false);
    }
  }, [isRestoring, validateProStatus, t]);

  const openUrl = useCallback(async (url: string) => {
    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        logger.warn('URL not supported', url);
      }
    } catch (error) {
      logger.error('Failed to open URL', error);
    }
  }, []);

  const handleEmail = useCallback(() => {
    const subject = encodeURIComponent('SwipeClean support');
    const body = encodeURIComponent(`\n\n--\nVersion: ${APP_VERSION}\nPlatform: ${Platform.OS}`);
    openUrl(`mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`);
  }, [openUrl]);

  const remainingLabel = isPro
    ? t('settings.subscription.unlimitedToday')
    : t('settings.subscription.remainingToday', {
        count: Number.isFinite(remainingToday) ? remainingToday : 0,
      });

  return (
    <SafeAreaView edges={['bottom']} style={styles.safe}>
      <Stack.Screen
        options={{
          title: t('settings.title'),
          headerShown: true,
          headerStyle: { backgroundColor: colors.bg },
          headerTitleStyle: { color: colors.textPrimary },
          headerTintColor: colors.textPrimary,
          headerBackTitle: t('settings.back'),
        }}
      />
      <ScrollView
        className="flex-1"
        contentContainerStyle={styles.scrollContent}
        testID={testID('settings', 'scroll')}
      >
        <Section title={t('settings.sections.subscription')}>
          <View style={styles.proCard}>
            <View style={styles.proHeader}>
              <Sparkles size={20} color={isPro ? colors.primary : colors.textSecondary} />
              <Text style={styles.proStatus}>
                {isPro
                  ? t('settings.subscription.proActive')
                  : t('settings.subscription.proInactive')}
              </Text>
            </View>
            <Text style={styles.proRemaining}>{remainingLabel}</Text>
          </View>

          {isPro ? (
            <Row
              label={t('settings.subscription.manage')}
              onPress={() => openUrl(APP_STORE_SUBSCRIPTION_URL)}
              accessoryRight={<ExternalLink size={18} color={colors.textSecondary} />}
              testIdKey="manageSubscription"
            />
          ) : null}

          <Row
            label={
              isRestoring
                ? t('settings.subscription.restoring')
                : t('settings.subscription.restore')
            }
            onPress={handleRestore}
            disabled={isRestoring}
            testIdKey="restorePurchases"
          />
        </Section>

        <Section title={t('settings.sections.preferences')}>
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <Globe size={18} color={colors.textSecondary} style={styles.rowIcon} />
              <Text style={styles.rowLabel}>{t('settings.preferences.language')}</Text>
            </View>
            <View style={styles.languageToggle}>
              <LanguagePill
                active={language === 'en'}
                label={t('settings.preferences.languageEn')}
                onPress={() => handleLanguageChange('en')}
                testIdKey="lang-en"
              />
              <LanguagePill
                active={language === 'es'}
                label={t('settings.preferences.languageEs')}
                onPress={() => handleLanguageChange('es')}
                testIdKey="lang-es"
              />
            </View>
          </View>

          <ToggleRow
            label={t('settings.preferences.haptics')}
            description={t('settings.preferences.hapticsDescription')}
            value={hapticFeedback}
            onValueChange={setHapticFeedback}
            testIdKey="haptics"
          />
          <ToggleRow
            label={t('settings.preferences.confirmDelete')}
            description={t('settings.preferences.confirmDeleteDescription')}
            value={confirmBeforeDelete}
            onValueChange={setConfirmBeforeDelete}
            testIdKey="confirmDelete"
          />
          <ToggleRow
            label={t('settings.preferences.autoplayNext')}
            description={t('settings.preferences.autoplayNextDescription')}
            value={autoPlayNext}
            onValueChange={setAutoPlayNext}
            testIdKey="autoPlayNext"
          />
          <ToggleRow
            label={t('compare.settings.autoKeeper')}
            description={t('compare.settings.autoKeeperDescription')}
            value={autoSuggestKeeper}
            onValueChange={setAutoSuggestKeeper}
            testIdKey="autoSuggestKeeper"
          />
          <ToggleRow
            label={t('settings.preferences.telemetry')}
            description={t('settings.preferences.telemetryDescription')}
            value={analyticsOptIn}
            onValueChange={handleAnalyticsToggle}
            testIdKey="telemetry"
          />
        </Section>

        <Section title={t('settings.sections.support')}>
          <Row
            label={t('settings.support.email')}
            onPress={handleEmail}
            accessoryRight={<ExternalLink size={18} color={colors.textSecondary} />}
            testIdKey="email"
          />
          <Row
            label={t('settings.support.rate')}
            onPress={() => openUrl(APP_STORE_REVIEW_URL)}
            accessoryRight={<Star size={18} color={colors.textSecondary} />}
            testIdKey="rate"
          />
        </Section>

        <Section title={t('settings.sections.about')}>
          <View style={styles.row}>
            <View style={styles.rowMain}>
              <HelpCircle size={18} color={colors.textSecondary} style={styles.rowIcon} />
              <Text style={styles.rowLabel}>{t('settings.about.version')}</Text>
            </View>
            <Text style={styles.rowValue}>{APP_VERSION}</Text>
          </View>
          <Row
            label={t('settings.about.privacy')}
            onPress={() => openUrl(PRIVACY_URL)}
            accessoryRight={<ExternalLink size={18} color={colors.textSecondary} />}
            testIdKey="privacy"
          />
          <Row
            label={t('settings.about.terms')}
            onPress={() => openUrl(TERMS_URL)}
            accessoryRight={<ExternalLink size={18} color={colors.textSecondary} />}
            testIdKey="terms"
          />
        </Section>
      </ScrollView>
    </SafeAreaView>
  );
}

interface SectionProps {
  title: string;
  children: React.ReactNode;
}

function Section({ title, children }: SectionProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

interface RowProps {
  label: string;
  onPress: () => void;
  accessoryRight?: React.ReactNode;
  disabled?: boolean;
  testIdKey: string;
}

function Row({ label, onPress, accessoryRight, disabled, testIdKey }: RowProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.row,
        styles.pressableRow,
        pressed && !disabled ? styles.rowPressed : null,
        disabled ? styles.rowDisabled : null,
      ]}
      testID={testID('settings', 'row', testIdKey)}
      {...a11yProps({ role: 'button', label, disabled })}
    >
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowAccessory}>
        {accessoryRight ?? <ChevronRight size={18} color={colors.textSecondary} />}
      </View>
    </Pressable>
  );
}

interface ToggleRowProps {
  label: string;
  description?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  testIdKey: string;
}

function ToggleRow({ label, description, value, onValueChange, testIdKey }: ToggleRowProps) {
  return (
    <View style={styles.row}>
      <View style={styles.rowTextBlock}>
        <Text style={styles.rowLabel}>{label}</Text>
        {description ? <Text style={styles.rowDescription}>{description}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        thumbColor={
          Platform.OS === 'android' ? (value ? colors.primary : colors.surface) : undefined
        }
        trackColor={{ false: colors.line, true: colors.primary }}
        testID={testID('settings', 'toggle', testIdKey)}
        {...a11yProps({ role: 'button', label, value: value ? 'on' : 'off' })}
      />
    </View>
  );
}

interface LanguagePillProps {
  active: boolean;
  label: string;
  onPress: () => void;
  testIdKey: string;
}

function LanguagePill({ active, label, onPress, testIdKey }: LanguagePillProps) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.languagePill, active ? styles.languagePillActive : null]}
      testID={testID('settings', 'language', testIdKey)}
      {...a11yProps({ role: 'button', label, value: active ? 'selected' : 'unselected' })}
    >
      <Text style={[styles.languagePillText, active ? styles.languagePillTextActive : null]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  scrollContent: { paddingBottom: 48 },
  section: { paddingHorizontal: 16, paddingTop: 24 },
  sectionTitle: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  sectionBody: {
    backgroundColor: colors.card,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 56,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  pressableRow: { backgroundColor: 'transparent' },
  rowPressed: { backgroundColor: colors.surface },
  rowDisabled: { opacity: 0.5 },
  rowMain: { flexDirection: 'row', alignItems: 'center', flexShrink: 1 },
  rowIcon: { marginRight: 12 },
  rowTextBlock: { flexShrink: 1, paddingRight: 16 },
  rowLabel: { color: colors.textPrimary, fontSize: 16, fontWeight: '500' },
  rowDescription: { color: colors.textSecondary, fontSize: 13, marginTop: 2 },
  rowValue: { color: colors.textSecondary, fontSize: 15 },
  rowAccessory: { marginLeft: 12 },
  proCard: {
    padding: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  proHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  proStatus: { color: colors.textPrimary, fontSize: 16, fontWeight: '600', marginLeft: 8 },
  proRemaining: { color: colors.textSecondary, fontSize: 13, marginTop: 6 },
  languageToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: 999,
    padding: 4,
  },
  languagePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  languagePillActive: { backgroundColor: colors.primary },
  languagePillText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
  languagePillTextActive: { color: colors.white },
});
