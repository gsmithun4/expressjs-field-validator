'use strict';

const matchesAnyRequirement = (value, keys) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const hasValue = key => Object.prototype.hasOwnProperty.call(value, key)
    && value[key] !== undefined && value[key] !== null && value[key] !== '';
  return keys.some(key => Array.isArray(key)
    ? key.length > 0 && key.every(hasValue)
    : hasValue(key));
};

module.exports = (location = 'body', validation = [], response = {}) => {
  const validator = (() => {
    const validate = (validation, req) => {
      const errorList = [];
      const { param, children, isArray, isObject } = validation;
      const getValue = (fieldValue, subParam) => {
        if (fieldValue)
          return fieldValue[subParam];

        switch (location) {
          case 'body':
            return req.body[param];
          case 'params':
            return req.params[param];
          case 'query':
            return req.query[param];
          case 'locals':
            return req.locals[param];
          case 'headers':
            return req.headers[param];
          default:
            return req.body[param];
        }
      };
      const checkEmpty = (value) => {
        //Checking if value is empty
        if (value instanceof Object) {
          //Array or Object 
          if (!value || JSON.stringify(value).length === 2) {
            return true;
          }

        } else if (isNaN(value) && value !== !!value && (!value || value === 'undefined' || value.trim() === '')) {
          //Not Number Not Boolean => String
          return true;
        }
        return false;
      };
      const getContainer = () => {
        switch (location) {
          case 'body': return req.body;
          case 'params': return req.params;
          case 'query': return req.query;
          case 'locals': return req.locals;
          case 'headers': return req.headers;
          default: return req.body;
        }
      };
      const isValueEmpty = (value, validateObj) => {
        if (validateObj.isArray) return Array.isArray(value) && value.length === 0;
        if (validateObj.isObject) return value instanceof Object && !Array.isArray(value) && Object.keys(value).length === 0;
        return value === undefined || value === null || value === '';
      };
      const supportedDateFormats = [
        'YYYY-MM-DD',
        'DD-MM-YYYY',
        'MM-DD-YYYY',
        'YYYY/MM/DD',
        'DD/MM/YYYY',
        'MM/DD/YYYY',
      ];
      const applyDefaultAndRemove = (validateObj, container) => {
        const { param, defaultValue, removeIfEmpty, isArray, isObject } = validateObj;
        const value = container[param];
        if (!isArray && !isObject && defaultValue !== undefined && (value === undefined || value === null || value === '')) {
          container[param] = defaultValue;
        }
        // Check field-level removeIfEmpty or global removeIfEmpty from response config
        const shouldRemoveIfEmpty = removeIfEmpty || response.removeIfEmpty;
        if (shouldRemoveIfEmpty) {
          const currentValue = container[param];
          if (isValueEmpty(currentValue, validateObj)) {
            delete container[param];
          }
        }
      };
      const parseDateParts = (dateString, fmt) => {
        let YYYY, MM, DD;
        switch (fmt) {
          case 'YYYY-MM-DD': [YYYY, MM, DD] = dateString.split('-'); break;
          case 'DD-MM-YYYY': [DD, MM, YYYY] = dateString.split('-'); break;
          case 'MM-DD-YYYY': [MM, DD, YYYY] = dateString.split('-'); break;
          case 'YYYY/MM/DD': [YYYY, MM, DD] = dateString.split('/'); break;
          case 'DD/MM/YYYY': [DD, MM, YYYY] = dateString.split('/'); break;
          case 'MM/DD/YYYY': [MM, DD, YYYY] = dateString.split('/'); break;
        }
        return { YYYY, MM, DD };
      };
      const formatDate = (parts, fmt) => {
        const { YYYY, MM, DD } = parts;
        switch (fmt) {
          case 'YYYY-MM-DD': return `${YYYY}-${MM}-${DD}`;
          case 'DD-MM-YYYY': return `${DD}-${MM}-${YYYY}`;
          case 'MM-DD-YYYY': return `${MM}-${DD}-${YYYY}`;
          case 'YYYY/MM/DD': return `${YYYY}/${MM}/${DD}`;
          case 'DD/MM/YYYY': return `${DD}/${MM}/${YYYY}`;
          case 'MM/DD/YYYY': return `${MM}/${DD}/${YYYY}`;
        }
      };
      const applyDateConversion = (validateObj, container, arrayIndex) => {
        const { param, isDate, format, convertToFormat } = validateObj;
        if (!isDate || !convertToFormat) return;
        if (!supportedDateFormats.includes(convertToFormat)) return;
        const isArrayElement = arrayIndex !== undefined;
        const value = isArrayElement ? container[arrayIndex] : container[param];
        if (value === undefined || value === null || value === '') return;
        const sourceFormat = format || 'YYYY-MM-DD';
        const parts = parseDateParts(value, sourceFormat);
        if (isArrayElement) {
          container[arrayIndex] = formatDate(parts, convertToFormat);
        } else {
          container[param] = formatDate(parts, convertToFormat);
        }
      };
      const checkFormat = (value, validateObj, fieldPath) => {
        const { param, isRequired, anyOneIsRequired, isNumber, isEmail, isUUID, isBoolean,
          length, message, isDate, format, isArray, isObject, range,
          includes, excludes, mobileNumber, customValidator, isMatching } = validateObj;

        const testRegEx = (regex, value) => {
          return regex.test(value);
        };
        const validateEmail = () => {
          const re = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;
          return testRegEx(re, String(value).toLowerCase());
        };
        const validateUUID = () => {
          const re = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
          return testRegEx(re, String(value));
        };
        const getErrorMessage = (err) => {
          return `${(message && message.toString().replace(/#value/g, value ? value.toString() : '')) || 'Invalid Field Error'}${response.debug ? (` :: ${value && value.toString()} : ${err}`) : ''}`;
        };
        const lengthCheck = (length, value) => {
          if (length) {
            let varVal = value;
            if (!isNaN(varVal)) {
              varVal = varVal.toString();
            }
            if (length.min && varVal.length < length.min) {
              throw new Error(`Minimum Length Must Be ${length.min}`);
            }
            if (length.max && varVal.length > length.max) {
              throw new Error(`Maximum Length Must Be ${length.max}`);
            }
          }
        };

        const dateCheck = (dateString, format) => {
          let regEx = /^\d{4}\/\d{2}\/\d{2}$/;
          let YYYY,MM,DD;

          switch (format) {
            case 'YYYY-MM-DD': 
              regEx = /^\d{4}-\d{2}-\d{2}$/;
              [YYYY, MM, DD] = dateString.split('-');
              break;
            case 'DD-MM-YYYY': 
              regEx = /^\d{2}-\d{2}-\d{4}$/;
              [DD, MM, YYYY] = dateString.split('-');
              break;
            case 'MM-DD-YYYY': 
              regEx = /^\d{2}-\d{2}-\d{4}$/;
              [MM, DD, YYYY] = dateString.split('-');
              break;
            case 'YYYY/MM/DD': 
              regEx = /^\d{4}\/\d{2}\/\d{2}$/;
              [YYYY, MM, DD] = dateString.split('/');
              break;
            case 'DD/MM/YYYY': 
              regEx = /^\d{2}\/\d{2}\/\d{4}$/;
              [DD, MM, YYYY] = dateString.split('/');
              break;
            case 'MM/DD/YYYY': 
              regEx = /^\d{2}\/\d{2}\/\d{4}$/;
              [MM, DD, YYYY] = dateString.split('/');
              break;
          }

          if (!dateString.match(regEx)) { // Invalid format
            return false;
          }
          let d = new Date(`${YYYY}-${MM}-${DD}`);
          let dNum = d.getTime();
          if(!dNum && dNum !== 0) { // NaN value, Invalid date
            return false;
          } 
          return true;
        };
        const throwError = (errMsg) => {
          throw new Error(errMsg || 'customValidator error');
        };
       
        try {
          if (customValidator) {
            if (typeof customValidator !== 'function') {
              throw new Error('Configured customValidator is not a function');
            }
            customValidator(value, req, throwError);
          } 
          if (anyOneIsRequired && !matchesAnyRequirement(value, anyOneIsRequired)) {
            return {
              location: fieldPath,
              param,
              message: getErrorMessage(`At least one required: ${JSON.stringify(anyOneIsRequired)}`),
            };
          }
          const isEmpty = checkEmpty(value);
          if (isRequired) {
            if (isEmpty) {
              throw new Error('Required');
            }
          }
          if (!isEmpty) {
            if (isArray && !Array.isArray(value)) {
              throw new Error('Must Be An Array');
            }
            if (isObject && (Array.isArray(value) || !(value instanceof Object))) {
              throw new Error('Must Be An Object');
            }
            if (!isArray && !isObject) {
              if (isNumber) {
                if (isNaN(value)) {
                  throw new Error('Must Be A Number');
                }
                if (range) {
                  if (!isNaN(range.min) && range.min > value) {
                    throw new Error(`Mininum Range Must Be ${range.min}`);
                  }
                  if (!isNaN(range.max) && range.max < value) {
                    throw new Error(`Maximum Range Must Be ${range.max}`);
                  }
                }
              }
  
              if (isEmail && !validateEmail()) {
                throw new Error('Must Be A Email Id');
              }

              if (isUUID && !validateUUID()) {
                throw new Error('Must Be A UUID');
              }

              if (isMatching) {
                const re = isMatching instanceof RegExp ? isMatching : new RegExp(isMatching);
                if (!testRegEx(re, String(value))) {
                  throw new Error(`Must Match Pattern ${isMatching}`);
                }
              }
              
              lengthCheck(length, value);
              
              if (isDate) {
                const checkDateFormat = format || 'YYYY-MM-DD';
  
                if (!supportedDateFormats.includes(checkDateFormat)) {
                  throw new Error(`Configured format not supported ${checkDateFormat}`);
                }
  
                if (!dateCheck(value, checkDateFormat)) {
                  throw new Error(`Must Be A Date With Format ${checkDateFormat}`);
                }
              }
              if (isBoolean) {
                if (value !== !!value && value.toLowerCase() !== 'true' && value.toLowerCase() !== 'false') {
                  throw new Error('Must Be A Boolean');
                }
              }
              if (includes && Array.isArray(includes) && includes.length > 0 && !includes.includes(value)) {
                throw new Error(`Must In ${includes.toString()}`);
              }
              if (excludes && Array.isArray(excludes) && excludes.length > 0 && excludes.includes(value)) {
                throw new Error(`Must Not Be In ${excludes.toString()}`);
              }
              if (mobileNumber) {
                if (mobileNumber.isCountryCodeMandatory && !(value.toString().startsWith(mobileNumber.countryCode) || value.toString().startsWith(`+${mobileNumber.countryCode}`))) {
                  throw new Error(`Must Not Be A Mobile Number Start With Country Code ${mobileNumber.countryCode}`);
                }
                let numberWithoutCC = value.toString();
                if (mobileNumber.countryCode) {
                  const resultArr = value.toString().split(mobileNumber.countryCode);
                  numberWithoutCC = resultArr[resultArr.length - 1];
                }
                lengthCheck(mobileNumber.length, numberWithoutCC);
              }
            }
          }

        } catch (err) {
          return { location, param, message :  getErrorMessage(err)};
        }
      };
      const getChildErrors = (child, value, parentPath) => {
        return child.map(c => {
          applyDefaultAndRemove(c, value);
          const subvalue = getValue(value, c.param);
          const fieldPath = `${parentPath}.${c.param}`;
          const err = checkFormat(subvalue, c, fieldPath);
          if (err)
            return [err];

          applyDateConversion(c, value);

          if (subvalue && c.children) {
            if (c.isArray) {
              return getChildArrayErrors(c.children, subvalue, fieldPath);
            } else if (c.isObject) {
              return getChildErrors(c.children, subvalue, fieldPath);
            }
          }
        });
      };
      const getChildArrayErrors = (child, value, parentPath) => {
        const arrayType = child[0];
        return value.map((v, index) => {
          if (arrayType.isObject && v && arrayType.children) {
            arrayType.children.forEach(c => applyDefaultAndRemove(c, v));
          }
          const fieldPath = `${parentPath}[${index}]`;
          const err = checkFormat(v, arrayType, fieldPath);
          if (err)
            return [err];

          applyDateConversion(arrayType, value, index);

          if (v && arrayType.children) {
            if (arrayType.isArray) {
              return getChildArrayErrors(arrayType.children, v, fieldPath);
            } else if (arrayType.isObject) {
              return getChildErrors(arrayType.children, v, fieldPath);
            }
          }
        });
      };
      applyDefaultAndRemove(validation, getContainer());
      const value = getValue();

      if (children && value instanceof Object) {
        if (isArray && Array.isArray(value)) {
          const arrayType = children[0];
          if (arrayType && arrayType.isObject && arrayType.children) {
            value.forEach(v => {
              if (v) arrayType.children.forEach(c => applyDefaultAndRemove(c, v));
            });
          }
        } else if (isObject) {
          children.forEach(c => applyDefaultAndRemove(c, value));
        }
      }

      const fieldPath = `${location}.${param}`;
      const errors = checkFormat(value, validation, fieldPath);

      if (errors)
        errorList.push(errors);
      else
        applyDateConversion(validation, getContainer());

      if (errorList.length === 0 && children && !checkEmpty(value)) {
        if (isArray) {
          errorList.push(getChildArrayErrors(children, value, fieldPath));
        } else if (isObject) {
          errorList.push(getChildErrors(children, value, fieldPath));
        }
      }
      if (errorList.length > 0)
        return errorList;
    };
    const validateFields = (req, res, next) => {
      const error = validation.map(validateObj => validate(validateObj, req)).flat(Infinity).filter(obj => obj);
      
      // Apply cleanUp if enabled - remove undeclared keys
      if (response.cleanUp) {
        const getDeclaredKeys = (validationList) => {
          const keys = new Set();
          validationList.forEach(v => {
            keys.add(v.param);
          });
          return keys;
        };
        const cleanUpContainer = (container, validationList) => {
          const declaredKeys = getDeclaredKeys(validationList);
          Object.keys(container).forEach(key => {
            if (!declaredKeys.has(key)) {
              delete container[key];
            } else {
              // Handle nested objects and arrays
              const validateObj = validationList.find(v => v.param === key);
              if (validateObj && validateObj.children && container[key]) {
                if (validateObj.isArray && Array.isArray(container[key])) {
                  const childType = validateObj.children[0];
                  if (childType && childType.isObject && childType.children) {
                    container[key].forEach(item => {
                      if (item && typeof item === 'object') {
                        cleanUpContainer(item, childType.children);
                      }
                    });
                  }
                } else if (validateObj.isObject && validateObj.children) {
                  cleanUpContainer(container[key], validateObj.children);
                }
              }
            }
          });
        };
        const container = (() => {
          switch (location) {
            case 'body': return req.body;
            case 'params': return req.params;
            case 'query': return req.query;
            case 'locals': return req.locals;
            case 'headers': return req.headers;
            default: return req.body;
          }
        })();
        if (container) cleanUpContainer(container, validation);
      }
      
      if (error && error.length > 0) {
        
        if (response.mode === 'forward') {
          req.locals.statusCode = response.errorCode || 422;
          req.locals.data = { error };
          req.locals.skipService = true;
          return next();

        } else // Reject
          return res.status(response.errorCode || 422).send({ error });

      } else
        return next();
    };
    return { validateFields };
  })();
  
  // Attach validation metadata for documentation generation
  const VALIDATION_META_KEY = Symbol.for('expressjs-field-validator:meta');
  validator.validateFields[VALIDATION_META_KEY] = {
    location,
    validation,
    response
  };
  
  return validator.validateFields;
};
