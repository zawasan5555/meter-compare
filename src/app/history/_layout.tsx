import { Stack } from 'expo-router';

// メーター画面から詳細に直接遷移しても「戻る」で一覧に戻れるようにする
export const unstable_settings = { initialRouteName: 'index' };

export default function HistoryLayout() {
  return (
    <Stack>
      <Stack.Screen name="index" options={{ title: '配車履歴', headerLargeTitle: true }} />
      <Stack.Screen name="[id]" options={{ title: '配車詳細', headerBackTitle: '履歴' }} />
    </Stack>
  );
}
