import * as xdebug from './xdebugConnection'

/** PHP only casts canonical decimal integers to int keys, so '007', '-0' or a number that is too big stay strings */
function isIntegerKey(key: string): boolean {
    return /^(0|-?[1-9][0-9]*)$/.test(key) && BigInt.asIntN(64, BigInt(key)) === BigInt(key)
}

function quote(value: string): string {
    return `'${value.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

export async function varExportProperty(property: xdebug.Property, indent: string = ''): Promise<string> {
    if (indent.length >= 20) {
        // prevent infinite recursion
        return `...`
    }

    let displayValue: string
    if (property.hasChildren || property.type === 'array' || property.type === 'object') {
        const properties = await property.getAllChildren()
        displayValue = (
            await Promise.all(
                properties.map(async property => {
                    const name = isIntegerKey(property.name) ? property.name : quote(property.name)
                    const indent2 = indent + '  '
                    if (property.hasChildren) {
                        return `${indent2}${name} => \n${indent2}${await varExportProperty(property, indent2)},`
                    } else {
                        return `${indent2}${name} => ${await varExportProperty(property, indent2)},`
                    }
                })
            )
        ).join('\n')

        if (property.type === 'array') {
            // for arrays, show the length, like a var_dump would do
            displayValue = `array (\n${displayValue}\n${indent})`
        } else if (property.type === 'object' && property.class) {
            // for objects, show the class name as type (if specified)
            displayValue = `${property.class}::__set_state(array(\n${displayValue}\n${indent}))`
        } else {
            // edge case: show the type of the property as the value
            displayValue = `?${property.type}?(\n${displayValue})`
        }
    } else {
        // for null, uninitialized, resource, etc. show the type
        displayValue = property.value || property.type === 'string' ? property.value : property.type
        if (property.type === 'string') {
            if (property.size > property.value.length) {
                const p2 = await property.context.stackFrame.connection.sendPropertyValueNameCommand(
                    property.fullName,
                    property.context
                )
                displayValue = p2.value
            }
            displayValue = quote(displayValue)
        } else if (property.type === 'bool') {
            displayValue = Boolean(parseInt(displayValue, 10)).toString()
        }
    }
    return displayValue
}
