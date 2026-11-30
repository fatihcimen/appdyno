import React, { useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

// before anything listens: inspect_app rn_logs reads it from what the runtime kept
console.log('rn-fixture up');

const ROWS = Array.from({ length: 100 }, (_, i) => `Row ${i + 1}`);

/** One screen of React Native's own components, each by a testID: a count, a button, a field and a long list. */
export default function App() {
  const [taps, setTaps] = useState(0);
  const [name, setName] = useState('');
  return (
    <View style={styles.screen}>
      <Text testID="taps">{`Taps: ${taps}`}</Text>
      <Pressable
        testID="add"
        accessibilityRole="button"
        accessibilityLabel="Add one"
        style={styles.button}
        onPress={() => {
          console.log(`tapped ${taps + 1}`);
          // a credential's shape, which rn_logs hides
          console.log('authorization: Bearer fixture-secret-token-0042');
          setTaps(taps + 1);
        }}
      >
        <Text>Add</Text>
      </Pressable>
      <TextInput
        testID="name"
        accessibilityLabel="Name"
        placeholder="Name"
        value={name}
        onChangeText={setName}
        style={styles.field}
      />
      <Text testID="greeting">{`Hello, ${name || 'nobody'}`}</Text>
      <FlatList
        testID="rows"
        data={ROWS}
        keyExtractor={(row) => row}
        renderItem={({ item }) => <Text style={styles.row}>{item}</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // below a status bar drawn over the app, as Android's edge to edge and the iPhone's notch have it
  screen: { flex: 1, paddingTop: 64, paddingHorizontal: 16, backgroundColor: '#fff' },
  button: { marginVertical: 12, padding: 12, backgroundColor: '#ddd', alignSelf: 'flex-start' },
  field: { borderWidth: 1, borderColor: '#999', padding: 8, marginBottom: 12 },
  row: { paddingVertical: 12 },
});
