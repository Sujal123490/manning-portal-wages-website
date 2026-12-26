import { redirect } from 'next/navigation';

/** Legacy route retained so old bookmarks do not strand users on the retired TOTP setup screen. */
export default function SecurityPage() {
  redirect('/dashboard');
}
