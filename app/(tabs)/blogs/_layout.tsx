import React from 'react';
import { Stack } from 'expo-router';
import { useColorScheme } from '@/components/useColorScheme';
import Colors from '@/constants/Colors';
import { ExternalBlogProvider } from '@/contexts/ExternalBlogContext';

export default function BlogsLayout() {
  const colorScheme = useColorScheme();
  const colors = Colors[colorScheme];

  return (
    <ExternalBlogProvider>
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.text,
        headerShadowVisible: false,
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Blogs', headerTitle: 'Blogs' }} />
      <Stack.Screen name="new" options={{ title: 'New post', presentation: 'modal' }} />
      <Stack.Screen name="edit" options={{ title: 'Edit post' }} />
      <Stack.Screen name="[id]" options={{ title: 'Post' }} />
      <Stack.Screen name="external" options={{ title: 'Article' }} />
    </Stack>
    </ExternalBlogProvider>
  );
}
