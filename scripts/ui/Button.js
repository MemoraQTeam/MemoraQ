import { html, forwardRef } from '../../libs/react.js';
import { motion } from '../../libs/motion.js';
import { cx } from '../utils/utils.js';

/**
 * Button with a tap animation.
 * variant: primary | secondary | ghost | subtle | danger
 * size: sm | md | lg | icon | icon-sm
 */
export const Button = forwardRef(function Button(
  { variant = 'secondary', size = 'md', icon, children, className, disabled, ...rest },
  ref,
) {
  return html`
    <${motion.button}
      ref=${ref}
      type="button"
      whileTap=${disabled ? undefined : { scale: 0.95 }}
      transition=${{ type: 'spring', stiffness: 600, damping: 30 }}
      disabled=${disabled}
      className=${cx('btn', `btn--${variant}`, `btn--${size}`, className)}
      ...${rest}
    >
      ${icon}${children}
    </${motion.button}>
  `;
});
