import { Link as RouterLink } from 'expo-router';
import type * as React from 'react';
import {
  Pressable as RNPressable,
  ScrollView as RNScrollView,
  Text as RNText,
  TextInput as RNTextInput,
  TouchableHighlight as RNTouchableHighlight,
  View as RNView,
  StyleSheet,
} from 'react-native';
import Animated from 'react-native-reanimated';
import {
  useCssElement as rawUseCssElement,
  useNativeVariable as useFunctionalVariable,
} from 'react-native-css';

// Typed escape hatch: react-native-css's useCssElement uses extremely complex
// generic inference that trips TS2590 ("union type too complex") on RN
// primitives like ScrollView and Animated.ScrollView. We've already declared
// the wrapper's external prop types — drop the internal generic constraint.
const cssElement = rawUseCssElement as unknown as (
  component: unknown,
  incomingProps: object,
  mapping: Record<string, string>
) => React.ReactElement;

export const useCSSVariable =
  process.env.EXPO_OS !== 'web'
    ? useFunctionalVariable
    : (variable: string) => `var(${variable})`;

export type ViewProps = React.ComponentPropsWithRef<typeof RNView> & { className?: string };
export function View(props: ViewProps) {
  return cssElement(RNView, props, { className: 'style' });
}
View.displayName = 'CSS(View)';

export type TextProps = React.ComponentPropsWithRef<typeof RNText> & { className?: string };
export function Text(props: TextProps) {
  return cssElement(RNText, props, { className: 'style' });
}
Text.displayName = 'CSS(Text)';

export type ScrollViewProps = React.ComponentPropsWithRef<typeof RNScrollView> & {
  className?: string;
  contentContainerClassName?: string;
};
export function ScrollView(props: ScrollViewProps) {
  return cssElement(RNScrollView, props, {
    className: 'style',
    contentContainerClassName: 'contentContainerStyle',
  });
}
ScrollView.displayName = 'CSS(ScrollView)';

export type PressableProps = React.ComponentPropsWithRef<typeof RNPressable> & { className?: string };
export function Pressable(props: PressableProps) {
  return cssElement(RNPressable, props, { className: 'style' });
}
Pressable.displayName = 'CSS(Pressable)';

export type TextInputProps = React.ComponentPropsWithRef<typeof RNTextInput> & { className?: string };
export function TextInput(props: TextInputProps) {
  return cssElement(RNTextInput, props, { className: 'style' });
}
TextInput.displayName = 'CSS(TextInput)';

export type AnimatedScrollViewProps = React.ComponentPropsWithRef<typeof Animated.ScrollView> & {
  className?: string;
  contentClassName?: string;
  contentContainerClassName?: string;
};
export function AnimatedScrollView(props: AnimatedScrollViewProps) {
  return cssElement(Animated.ScrollView, props, {
    className: 'style',
    contentClassName: 'contentContainerStyle',
    contentContainerClassName: 'contentContainerStyle',
  });
}
AnimatedScrollView.displayName = 'CSS(AnimatedScrollView)';

function TouchableHighlightInner(props: React.ComponentPropsWithRef<typeof RNTouchableHighlight>) {
  const flat = StyleSheet.flatten(props.style) ?? {};
  const { underlayColor, ...style } = flat as { underlayColor?: string } & Record<string, unknown>;
  return <RNTouchableHighlight underlayColor={underlayColor} {...props} style={style} />;
}

export function TouchableHighlight(
  props: React.ComponentPropsWithRef<typeof RNTouchableHighlight> & { className?: string }
) {
  return cssElement(TouchableHighlightInner, props, { className: 'style' });
}
TouchableHighlight.displayName = 'CSS(TouchableHighlight)';

export const Link = (
  props: React.ComponentPropsWithRef<typeof RouterLink> & { className?: string }
) => {
  return cssElement(RouterLink, props, { className: 'style' });
};

Link.Trigger = RouterLink.Trigger;
Link.Menu = RouterLink.Menu;
Link.MenuAction = RouterLink.MenuAction;
Link.Preview = RouterLink.Preview;
