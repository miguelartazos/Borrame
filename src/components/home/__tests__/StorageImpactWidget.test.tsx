import React from 'react';
import { render } from '@testing-library/react-native';
import * as FileSystem from 'expo-file-system';
import { StorageImpactWidget } from '../StorageImpactWidget';

// Mock dependencies
jest.mock('expo-file-system');
jest.mock('expo-haptics');
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, fallback?: string) => fallback || key,
  }),
}));
jest.mock('../../../store/useSettings', () => ({
  useSettings: () => ({ hapticFeedback: true }),
}));
jest.mock('../../../store/usePendingStore', () => ({
  usePendingSpaceEstimate: () => 1024 * 1024 * 100, // 100MB
}));

describe('StorageImpactWidget', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should show unknown when storage info fails to load', async () => {
    // Mock FileSystem to throw error
    (FileSystem.getFreeDiskStorageAsync as jest.Mock).mockRejectedValue(
      new Error('Storage unavailable')
    );
    (FileSystem.getTotalDiskCapacityAsync as jest.Mock).mockRejectedValue(
      new Error('Storage unavailable')
    );

    const { findByText } = render(<StorageImpactWidget />);

    // Should show dash instead of percentage
    const unknownText = await findByText('—');
    expect(unknownText).toBeTruthy();

    // Should show unknown label
    const unknownLabel = await findByText('storage.unknown');
    expect(unknownLabel).toBeTruthy();
  });

  it('should show correct percentage when storage loads successfully', async () => {
    // Mock successful storage response
    const mockFree = 50 * 1024 * 1024 * 1024; // 50GB free
    const mockTotal = 128 * 1024 * 1024 * 1024; // 128GB total

    (FileSystem.getFreeDiskStorageAsync as jest.Mock).mockResolvedValue(mockFree);
    (FileSystem.getTotalDiskCapacityAsync as jest.Mock).mockResolvedValue(mockTotal);

    const { findByText } = render(<StorageImpactWidget />);

    // Should calculate and show percentage (78GB used = 61%)
    const percentage = await findByText('61%');
    expect(percentage).toBeTruthy();
  });

  it('should not show progress bar when storage info is unavailable', async () => {
    // Mock FileSystem to throw error
    (FileSystem.getFreeDiskStorageAsync as jest.Mock).mockRejectedValue(
      new Error('Storage unavailable')
    );
    (FileSystem.getTotalDiskCapacityAsync as jest.Mock).mockRejectedValue(
      new Error('Storage unavailable')
    );

    const { queryByTestId } = render(<StorageImpactWidget />);

    // Progress bar should not be rendered when there's an error
    const progressBar = queryByTestId('progress-bar');
    expect(progressBar).toBeNull();
  });
});
