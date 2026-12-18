import React, { useEffect, useState } from 'react';
import { Button, Card, Heading, Text, TextField } from '@radix-ui/themes';
import { useRole } from '../auth/RoleContext';
import TrainerProfileFields, { readTrainerProfile } from './TrainerProfileFields';

const TrainerProfileEditor = () => {
  const { userId, api, isDemo } = useRole();
  const [profile, setProfile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    api.fetchTrainers(userId).then(([trainer]) => {
      if (!trainer) throw new Error();
      if (active) setProfile(trainer);
    }).catch(() => {
      if (active) setError('Couldn’t load your profile. Refresh the page to try again.');
    });
    return () => { active = false; };
  }, [api, userId]);

  const save = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const password = form.elements.password?.value;
      const updated = await readTrainerProfile(form, profile.photo);
      await api.saveTrainerProfile(userId, updated, password);
      setProfile({ ...updated, specialties: updated.specialties.split(',') });
      if (form.elements.password) form.elements.password.value = '';
      form.elements.photo.value = '';
      if (form.elements.removePhoto) form.elements.removePhoto.checked = false;
      setSaved(true);
    } catch (err) {
      setError(err instanceof TypeError ? 'Couldn’t connect. Please try again.' : err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card size="3">
      <Heading mb="4" size="5">Trainer profile</Heading>
      {profile ? (
        <form onSubmit={save} onChange={() => setSaved(false)}>
          <fieldset className="stack-form profile-fields" disabled={saving}>
            <TrainerProfileFields profile={profile} />
            {!isDemo && (
              <TextField.Root required type="password" name="password" autoComplete="current-password"
                aria-label="Current password" placeholder="Confirm your current password to save" />
            )}
            <Button type="submit" loading={saving}>Save profile</Button>
          </fieldset>
        </form>
      ) : !error && <Text>Loading profile…</Text>}
      {error && <Text as="p" mt="3" role="alert" color="red">{error}</Text>}
      {saved && <Text as="p" mt="3" role="status" color="green">Your profile is up to date.</Text>}
    </Card>
  );
};

export default TrainerProfileEditor;
