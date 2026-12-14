import React from 'react';
import { Avatar, Flex, Select, Text, TextArea, TextField } from '@radix-ui/themes';

export const trainingFormats = ['Virtual', 'In person', 'Hybrid'];

async function resizePhoto(file) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose a photo smaller than 10 MB.');
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Choose a valid JPEG, PNG or WebP photo.');
  });
  const canvas = document.createElement('canvas');
  const size = Math.min(image.width, image.height);
  canvas.width = canvas.height = Math.min(size, 384);
  const context = canvas.getContext('2d');
  context.drawImage(image, (image.width - size) / 2, (image.height - size) / 2, size, size,
    0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.84);
}

export async function readTrainerProfile(form, currentPhoto = '') {
  const data = new FormData(form);
  const file = data.get('photo');
  let photo = data.has('removePhoto') ? '' : currentPhoto;
  if (file?.size) photo = await resizePhoto(file);
  return {
    bio: data.get('bio'),
    certifications: data.get('certifications'),
    experience: data.get('experience'),
    specialties: data.get('specialties'),
    format: data.get('format') || '',
    price: data.get('price'),
    photo,
  };
}

const TrainerProfileFields = ({ profile = {} }) => (
  <>
    <Text weight="medium">Public trainer profile</Text>
    <TextArea aria-label="Biography" name="bio" placeholder="Tell clients about your coaching style" rows={3}
      maxLength={1500} defaultValue={profile.bio || ''} />
    <TextField.Root aria-label="Certifications" name="certifications" placeholder="Certifications"
      maxLength={500} defaultValue={profile.certifications || ''} />
    <TextField.Root aria-label="Experience in years" name="experience" type="number" min="0" max="99"
      placeholder="Experience (years)" defaultValue={profile.experience ?? ''} />
    <TextField.Root aria-label="Specialties" name="specialties" placeholder="Specialties, separated by commas"
      maxLength={250} defaultValue={profile.specialties?.join(', ') || ''} />
    <Select.Root name="format" defaultValue={profile.format || ''}>
      <Select.Trigger aria-label="Training format" placeholder="Training format" />
      <Select.Content>
        {trainingFormats.map((format) => <Select.Item key={format} value={format}>{format}</Select.Item>)}
      </Select.Content>
    </Select.Root>
    <TextField.Root aria-label="Price per session in dollars" name="price" type="number" min="0" max="999999.99"
      step="0.01" placeholder="Price per session ($)" defaultValue={profile.price ?? ''} />
    {profile.photo && (
      <Flex align="center" gap="3">
        <Avatar src={profile.photo} fallback="T" size="5" radius="full" />
        <label><input type="checkbox" name="removePhoto" /> Remove current photo</label>
      </Flex>
    )}
    <label className="field-label">
      Profile photo
      <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
      <Text size="1" color="gray">JPEG, PNG or WebP up to 10 MB. Photos are cropped to a square.</Text>
    </label>
  </>
);

export default TrainerProfileFields;
