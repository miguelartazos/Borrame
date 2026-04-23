import React, { Component } from 'react';
import type { ReactNode } from 'react';
import { View, Text, Pressable } from 'react-native';
import { AlertTriangle } from 'lucide-react-native';
import { logger } from '../../lib/logger';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class LibraryErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    logger.error('Library UI Error:', error, { errorInfo });
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return <>{this.props.fallback}</>;
      }

      return (
        <View className="flex-1 items-center justify-center p-6">
          <AlertTriangle size={48} color="#EF4444" />
          <Text className="text-xl font-semibold text-white mt-4 mb-2">Display Error</Text>
          <Text className="text-gray-400 text-center mb-6">
            Some visual effects couldn't load. The app is still working.
          </Text>
          <Pressable onPress={this.handleReset} className="bg-primary-500 px-6 py-3 rounded-lg">
            <Text className="text-white font-semibold">Try Again</Text>
          </Pressable>
        </View>
      );
    }

    return this.props.children;
  }
}
