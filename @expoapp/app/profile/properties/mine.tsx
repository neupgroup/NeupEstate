import { ProfilePropertiesPage } from './profile-properties-page';

// Render the signed-in user's owned properties route.
export default function MyPropertiesPage() {
  return <ProfilePropertiesPage kind="mine" />;
}
