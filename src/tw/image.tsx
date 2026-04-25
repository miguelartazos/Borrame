import { Image as RNImage } from 'expo-image';
import type * as React from 'react';
import { StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { useCssElement as rawUseCssElement } from 'react-native-css';

const cssElement = rawUseCssElement as unknown as (
  component: unknown,
  incomingProps: object,
  mapping: Record<string, string>
) => React.ReactElement;

const AnimatedExpoImage = Animated.createAnimatedComponent(RNImage);

function CSSImage(props: React.ComponentProps<typeof AnimatedExpoImage>) {
  const flat = StyleSheet.flatten(props.style) ?? {};
  const { objectFit, objectPosition, ...style } = flat as {
    objectFit?: 'cover' | 'contain' | 'fill' | 'scale-down' | 'none';
    objectPosition?: string;
  } & Record<string, unknown>;

  return (
    <AnimatedExpoImage
      contentFit={objectFit}
      // @ts-expect-error: objectPosition is a CSS string; ImageContentPosition accepts it at runtime
      contentPosition={objectPosition}
      {...props}
      source={typeof props.source === 'string' ? { uri: props.source } : props.source}
      style={style as React.ComponentProps<typeof AnimatedExpoImage>['style']}
    />
  );
}

export type ImageProps = React.ComponentProps<typeof CSSImage> & { className?: string };
export function Image(props: ImageProps) {
  return cssElement(CSSImage, props, { className: 'style' });
}
Image.displayName = 'CSS(Image)';
