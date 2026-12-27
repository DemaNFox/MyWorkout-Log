export interface Activity {
  id: string;
  date: string;
  name: string;
  duration: number | null;
  sets: number;
}
export interface Movement {
  key: string;
  name: string;
  muscle: string | null;
  sets: number;
  mode: string;
}
export interface SessionActivity extends Activity {
  movements: Movement[];
}
