import { tintIcon } from '../../theme-icons'
Component({
  properties: { name: String, tint: String },
  data: { source: '' },
  observers: {
    'name,tint'(name: string, tint: string) {
      if (name && tint) this.setData({ source: tintIcon(name, tint) })
    },
  },
})
