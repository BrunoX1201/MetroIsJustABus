import { z } from 'zod';

// FD-01, FD-02, design §4: trim, lower case, zod's email format, at most 254 characters after normalisation.
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

/** Length in code points, not UTF-16 units (FD-02). Never trimmed. */
const password = (min: number) =>
  z.string().refine((value) => {
    const length = [...value].length;
    return length >= min && length <= 128;
  });

export const registerSchema = z.strictObject({ email, password: password(8) });
// Login: any 1..128 password, so a short one gives 401 and not 400 (design §4).
export const loginSchema = z.strictObject({ email, password: password(1) });
