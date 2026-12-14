/**
 * The lazy Client chunk for the local draw.io editor.
 *
 * @drawio/react owns the iframe and the embed protocol; the host supplies a
 * vendored draw.io at a loopback origin. Keeping this wrapper tiny lets the
 * main plugin start without shipping the editor's client code up front.
 */

export { DrawioEditor } from '@drawio/react'
