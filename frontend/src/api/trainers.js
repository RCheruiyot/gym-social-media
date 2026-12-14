const API_BASE_URL = process.env.REACT_APP_API_BASE_URL || 'http://localhost:5000';

export const fetchTrainers = async (id) => {
  const response = await fetch(`${API_BASE_URL}/api/trainers${id ? `?id=${id}` : ''}`);
  if (!response.ok) throw new Error('Couldn’t load trainer profiles.');
  const trainers = await response.json();
  return trainers.map((trainer) => ({
    ...trainer,
    specialties: [...new Set((trainer.specialties || '').split(',').map((item) => item.trim()).filter(Boolean))],
    price: trainer.price == null ? null : Number(trainer.price),
    rating: trainer.rating == null ? null : Number(trainer.rating),
    reviewCount: Number(trainer.reviewCount || 0),
  }));
};

export const saveTrainerProfile = async (id, profile, password) => {
  const response = await fetch(`${API_BASE_URL}/api/trainers/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile, password }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.message || 'Couldn’t save your profile. Please try again.');
  }
};
