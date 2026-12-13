export const profilePhotoMaxBytes = 256 * 1024;
export const profilePhotoTypes = ['image/png', 'image/jpeg', 'image/webp'];

export function inlineProfilePhoto(value: unknown) {
  return typeof value === 'string'
    && value.length <= Math.ceil(profilePhotoMaxBytes / 3) * 4 + 32
    && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
    ? value : null;
}
