import { Pressable, Text, View } from 'react-native';

export default function SentryTestScreen() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 }}>
      <Text testID="sentry-test-title">Sentry test trigger</Text>
      <Pressable
        testID="sentry-test-throw"
        accessibilityRole="button"
        style={{ padding: 16, backgroundColor: '#B73820', borderRadius: 8 }}
        onPress={() => {
          const message = `Sentry test error ${Date.now()}`;
          setTimeout(() => {
            throw new Error(message);
          }, 50);
        }}
      >
        <Text style={{ color: '#fff' }}>Throw Sentry test error</Text>
      </Pressable>
    </View>
  );
}
